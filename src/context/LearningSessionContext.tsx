import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { LearningSpec } from "../learning/catalog";
import type {
  KnowledgeCheck,
  LearningPhase,
  LiveCoachPhase,
  PersonalizationContext,
  TutorStep,
} from "../data/learning/learningSessionTypes";
import type { PathTopic } from "../data/learning/pathTopics";
import type { LiveCanvasPayload } from "../learning/liveCanvasTypes";
import {
  parseLiveCanvasToolArgsWithResult,
  type ParseLiveCanvasResult,
} from "../learning/liveCanvasTypes";
import { extractKnowledgeCheckFromSpec } from "../lib/extractKnowledgeCheck";
import { deriveCompletionTakeaway } from "../lib/deriveCompletionTakeaway";
import { useOptionalAgentContext } from "./AgentContextProvider";
import {
  formatIntakePersonalizationDetail,
  learningPhaseLabel,
  learningPhaseToActivityArea,
} from "../data/agent-context/employeeActivityLog";
import { getDirectReport } from "../data/directReports";
import { buildPathReadyCoachSpeech } from "../data/learnerLivePrompt";
import {
  emptyTutorSnapshot,
  normalizeTutorTopic,
  parseSaveTutorArgs,
  parseSkillMapArgs,
  parseTutorScopeArgs,
  persistTutorSnapshot,
  tutorTopicKey,
  type TutorSnapshot,
} from "../data/learning/tutorState";
import { streamLearningPath } from "../lib/streamLearningPath";
import type { WebSearchSource } from "../lib/groundingSources";

export type CoachActivityPhase = "idle" | "processing" | "updating_canvas";

export type CoachActivity = {
  phase: CoachActivityPhase;
  message: string | null;
};

const IDLE_COACH_ACTIVITY: CoachActivity = { phase: "idle", message: null };

export type VoiceSessionRequest = {
  topicTitle?: string;
  livePhase: LiveCoachPhase;
  kickoffText?: string;
  replaceExisting?: boolean;
  knowledgeCheck?: {
    question: string;
  };
  tutorSnapshot?: TutorSnapshot | null;
};

export type SkillMapUpdateResult =
  | { ok: true; snapshot: TutorSnapshot; checkpointDue: boolean }
  | { ok: false; error: string };

export type SaveTutorResult =
  | { ok: true; snapshot: TutorSnapshot }
  | { ok: false; error: string };

type LearningSessionContextValue = {
  goal: string;
  setGoal: (goal: string) => void;
  phase: LearningPhase;
  selectedTopic: PathTopic | null;
  personalization: PersonalizationContext | null;
  knowledgeCheck: KnowledgeCheck | null;
  completionFeedback: string | null;
  completionTakeaway: string | null;
  intakeQuestionsAnswered: number;
  spec: LearningSpec | null;
  pathResearchSources: WebSearchSource[];
  liveCanvas: LiveCanvasPayload | null;
  isGenerating: boolean;
  canvasUpdateVersion: number;
  canvasSyncError: string | null;
  generateError: string | null;
  generatePath: (goalText?: string) => Promise<void>;
  generatePersonalizedPath: (input: PersonalizationContext) => Promise<void>;
  selectTopic: (topic: PathTopic) => void;
  startFreeform: () => void;
  startManagerCoach: (focusEmployeeId?: string | null) => void;
  startRehearse: () => void;
  tutorStep: TutorStep;
  tutorSnapshot: TutorSnapshot | null;
  openTutorSetup: () => void;
  beginTutor: (topic: string, resume: TutorSnapshot | null) => void;
  applyTutorScope: (toolArgs: unknown) => { ok: true; snapshot: TutorSnapshot } | { ok: false; error: string };
  applySkillMap: (toolArgs: unknown) => SkillMapUpdateResult;
  saveTutorCheckpoint: (toolArgs: unknown) => SaveTutorResult;
  managerCoachFocusEmployeeId: string | null;
  advancePhase: (next: LearningPhase) => void;
  recordIntakeAnswer: () => void;
  applyLiveCanvas: (toolArgs: unknown) => ParseLiveCanvasResult;
  isLiveConnected: boolean;
  setIsLiveConnected: (live: boolean) => void;
  coachActivity: CoachActivity;
  setCoachActivity: Dispatch<SetStateAction<CoachActivity>>;
  voiceSessionRequest: VoiceSessionRequest | null;
  clearVoiceSessionRequest: () => void;
  sendCoachTextRef: MutableRefObject<((text: string) => void) | null>;
  stopLiveLearnerConversationRef: MutableRefObject<(() => void) | null>;
  beginAssessment: () => void;
  markPathComplete: (feedback: string, takeaway?: string) => void;
  /** Stop voice + clear learner transcript; reset to topic picker. */
  returnToCoachHome: () => void;
};

const LearningSessionContext = createContext<LearningSessionContextValue | null>(null);

export function LearningSessionProvider({ children }: { children: ReactNode }) {
  const agentContext = useOptionalAgentContext();
  const [goal, setGoal] = useState("");
  const [phase, setPhase] = useState<LearningPhase>("select_topic");
  const [selectedTopic, setSelectedTopic] = useState<PathTopic | null>(null);
  const [personalization, setPersonalization] = useState<PersonalizationContext | null>(null);
  const [knowledgeCheck, setKnowledgeCheck] = useState<KnowledgeCheck | null>(null);
  const [completionFeedback, setCompletionFeedback] = useState<string | null>(null);
  const [completionTakeaway, setCompletionTakeaway] = useState<string | null>(null);
  const [intakeQuestionsAnswered, setIntakeQuestionsAnswered] = useState(0);
  const [spec, setSpec] = useState<LearningSpec | null>(null);
  const [pathResearchSources, setPathResearchSources] = useState<WebSearchSource[]>([]);
  const [liveCanvas, setLiveCanvas] = useState<LiveCanvasPayload | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [canvasUpdateVersion, setCanvasUpdateVersion] = useState(0);
  const [canvasSyncError, setCanvasSyncError] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [coachActivity, setCoachActivity] = useState<CoachActivity>(IDLE_COACH_ACTIVITY);
  const [managerCoachFocusEmployeeId, setManagerCoachFocusEmployeeId] = useState<string | null>(
    null
  );
  const [voiceSessionRequest, setVoiceSessionRequest] = useState<VoiceSessionRequest | null>(
    null
  );
  const [tutorStep, setTutorStep] = useState<TutorStep>("setup");
  const [tutorSnapshot, setTutorSnapshot] = useState<TutorSnapshot | null>(null);
  const sendCoachTextRef = useRef<((text: string) => void) | null>(null);
  const stopLiveLearnerConversationRef = useRef<(() => void) | null>(null);
  const lastLoggedCanvasTopicRef = useRef<string | null>(null);
  const phaseRef = useRef<LearningPhase>(phase);
  phaseRef.current = phase;
  const tutorSnapshotRef = useRef<TutorSnapshot | null>(tutorSnapshot);
  tutorSnapshotRef.current = tutorSnapshot;
  const tutorSittingTaughtRef = useRef<Set<string>>(new Set());
  const tutorWorkedBaselineRef = useRef<Set<string>>(new Set());

  const clearVoiceSessionRequest = useCallback(() => {
    setVoiceSessionRequest(null);
  }, []);

  const selectTopic = useCallback((topic: PathTopic) => {
    setSelectedTopic(topic);
    setGoal(topic.title);
    setPhase("intake");
    setPersonalization(null);
    setKnowledgeCheck(null);
    setCompletionFeedback(null);
    setCompletionTakeaway(null);
    setIntakeQuestionsAnswered(0);
    setSpec(null);
    setPathResearchSources([]);
    setLiveCanvas(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    lastLoggedCanvasTopicRef.current = null;
    agentContext?.logEmployeeActivity({
      area: "Learning path",
      action: `Started path: ${topic.title}`,
      detail: "Voice intake — two personalization questions.",
    });

    setVoiceSessionRequest({
      topicTitle: topic.title,
      livePhase: "intake",
      kickoffText: `[The learner chose the "${topic.title}" path from the menu. Intake starts now—they have not answered any questions yet. Say you're getting into ${topic.title}, then ask question 1 about prior knowledge only. Do not say "sounds good" or treat this message as their answer.]`,
      replaceExisting: true,
    });
  }, [agentContext]);

  const startFreeform = useCallback(() => {
    setSelectedTopic(null);
    setManagerCoachFocusEmployeeId(null);
    setPhase("freeform");
    setPersonalization(null);
    setKnowledgeCheck(null);
    setIntakeQuestionsAnswered(0);
    setSpec(null);
    setLiveCanvas(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    lastLoggedCanvasTopicRef.current = null;
    agentContext?.logEmployeeActivity({
      area: "Explore",
      action: "Opened Explore freely",
      detail: "Voice + live canvas; open-ended learning topic.",
    });

    setVoiceSessionRequest({
      livePhase: "freeform",
      replaceExisting: true,
      kickoffText:
        "I'm exploring freely. Welcome me briefly, put a starter frame on the canvas for what I might ask, and ask what I want to learn.",
    });
  }, [agentContext]);

  const startRehearse = useCallback(() => {
    setSelectedTopic(null);
    setManagerCoachFocusEmployeeId(null);
    setPhase("rehearse");
    setPersonalization(null);
    setKnowledgeCheck(null);
    setSpec(null);
    setLiveCanvas(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    agentContext?.logEmployeeActivity({
      area: "Rehearse",
      action: "Opened Rehearse with Mark",
      detail: "Meet-style rating delivery roleplay on Coach canvas.",
    });

    setVoiceSessionRequest(null);
    setCoachActivity(IDLE_COACH_ACTIVITY);
  }, [agentContext]);

  const returnToCoachHome = useCallback(() => {
    const leavingPhase = phaseRef.current;
    const pathTopic = selectedTopic?.title;

    stopLiveLearnerConversationRef.current?.();
    setPhase("select_topic");
    setSelectedTopic(null);
    setManagerCoachFocusEmployeeId(null);
    setSpec(null);
    setPathResearchSources([]);
    setLiveCanvas(null);
    setKnowledgeCheck(null);
    setCompletionFeedback(null);
    setCompletionTakeaway(null);
    setPersonalization(null);
    setIntakeQuestionsAnswered(0);
    setGoal("");
    setGenerateError(null);
    setCanvasSyncError(null);
    setIsGenerating(false);
    setVoiceSessionRequest(null);
    setCoachActivity(IDLE_COACH_ACTIVITY);
    setTutorStep("setup");
    setTutorSnapshot(null);
    tutorSittingTaughtRef.current = new Set();
    tutorWorkedBaselineRef.current = new Set();
    lastLoggedCanvasTopicRef.current = null;

    if (agentContext && leavingPhase !== "select_topic") {
      agentContext.logEmployeeActivity({
        area: learningPhaseToActivityArea(leavingPhase),
        action: `Left ${learningPhaseLabel(leavingPhase)}`,
        detail: pathTopic ? `Topic: ${pathTopic}` : undefined,
      });
    }
  }, [agentContext, selectedTopic]);


  const startManagerCoach = useCallback((focusEmployeeId?: string | null) => {
    const focus = focusEmployeeId?.trim() || null;
    setSelectedTopic(null);
    setManagerCoachFocusEmployeeId(focus);
    setPhase("manager_coach");
    setPersonalization(null);
    setKnowledgeCheck(null);
    setIntakeQuestionsAnswered(0);
    setSpec(null);
    setLiveCanvas(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    const focusName = focus ? getDirectReport(focus)?.name : null;
    lastLoggedCanvasTopicRef.current = null;

    agentContext?.logEmployeeActivity({
      area: "Manager copilot",
      action: "Opened Manager copilot",
      detail: focusName
        ? `May focus on ${focusName}; voice + canvas for planning and frameworks.`
        : "Voice + canvas for performance, leadership, and team questions.",
    });

    setVoiceSessionRequest({
      livePhase: "manager_coach",
      replaceExisting: true,
      kickoffText: focus
        ? `I'm using the manager copilot. I may have questions about the direct report in session focus or anything else about leading the team. Welcome me briefly and ask what I want to work on.`
        : "I'm using the manager copilot. Welcome me briefly and ask what I want to work on—performance, leadership, a direct report, or how our process works.",
    });
  }, [agentContext]);

  const advancePhase = useCallback((next: LearningPhase) => {
    setPhase(next);
  }, []);

  const openTutorSetup = useCallback(() => {
    stopLiveLearnerConversationRef.current?.();
    setPhase("tutor");
    setTutorStep("setup");
    setTutorSnapshot(null);
    setSelectedTopic(null);
    setManagerCoachFocusEmployeeId(null);
    setSpec(null);
    setPathResearchSources([]);
    setLiveCanvas(null);
    setKnowledgeCheck(null);
    setCompletionFeedback(null);
    setCompletionTakeaway(null);
    setPersonalization(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    setIsGenerating(false);
    setVoiceSessionRequest(null);
    setCoachActivity(IDLE_COACH_ACTIVITY);
    tutorSittingTaughtRef.current = new Set();
    tutorWorkedBaselineRef.current = new Set();
    lastLoggedCanvasTopicRef.current = null;
    agentContext?.logEmployeeActivity({
      area: "Tutor",
      action: "Opened Socratic tutor",
      detail: "Pick or name a topic, lock the setting, then a short diagnostic.",
    });
  }, [agentContext]);

  const beginTutor = useCallback((topic: string, resume: TutorSnapshot | null) => {
    const title = normalizeTutorTopic(topic);
    if (!title) return;
    const resuming = resume != null && resume.subskills.length > 0 && tutorTopicKey(resume.topic) === tutorTopicKey(title);
    const snapshot = resuming
      ? { ...resume, topic: title, stage: "teaching" as const }
      : emptyTutorSnapshot(title);

    tutorWorkedBaselineRef.current = new Set(snapshot.worked.map((name) => name.toLowerCase()));
    tutorSittingTaughtRef.current = new Set();
    setTutorSnapshot(snapshot);
    setTutorStep("session");
    setPhase("tutor");
    setGoal(title);
    setSelectedTopic(null);
    setManagerCoachFocusEmployeeId(null);
    setSpec(null);
    setLiveCanvas(null);
    setKnowledgeCheck(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    lastLoggedCanvasTopicRef.current = null;

    agentContext?.logEmployeeActivity({
      area: "Tutor",
      action: resuming ? `Resumed tutor: ${title}` : `Started tutor: ${title}`,
      detail: resuming
        ? `Focus: ${snapshot.focus || "skill map"}`
        : "Scope first, then a few diagnostic questions.",
    });

    const kickoffText = resuming
      ? `[Resume. The skill map for "${title}" is already on the canvas. Scope: "${snapshot.scope || "already set"}". Focus: "${snapshot.focus}". Do not reopen the scope. Do not re-diagnose. Do not treat this message as their answer. In one sentence, say you are picking up at that focus, then ask one question about it.]`
      : `[The learner chose to master "${title}". Scope is not locked. They have not answered. Do not assume the common meaning of this topic. Name the real fork in one question, such as a university course catalog versus a corporate system for employee training, and stop. Do not teach. Do not call set_tutor_scope until they choose. Do not call set_skill_map. Do not say "sounds good" or treat this message as their answer.]`;

    setVoiceSessionRequest({
      topicTitle: title,
      livePhase: "tutor",
      replaceExisting: true,
      tutorSnapshot: resuming ? snapshot : null,
      kickoffText,
    });
  }, [agentContext]);

  const applyTutorScope = useCallback((toolArgs: unknown) => {
    const parsed = parseTutorScopeArgs(toolArgs, tutorSnapshotRef.current);
    if (parsed.ok === false) {
      setCanvasSyncError(parsed.error);
      return parsed;
    }
    setTutorSnapshot(parsed.snapshot);
    setTutorStep("session");
    setPhase("tutor");
    setGoal(parsed.snapshot.topic);
    setCanvasSyncError(null);
    agentContext?.logEmployeeActivity({
      area: "Tutor",
      action: `Scoped tutor: ${parsed.snapshot.topic}`,
      detail: parsed.snapshot.scope,
    });
    return parsed;
  }, [agentContext]);

  const applySkillMap = useCallback((toolArgs: unknown): SkillMapUpdateResult => {
    const parsed = parseSkillMapArgs(toolArgs, tutorSnapshotRef.current);
    if (parsed.ok === false) {
      setCanvasSyncError(parsed.error);
      return { ok: false, error: parsed.error };
    }

    for (const name of parsed.taughtThisCall) {
      if (!tutorWorkedBaselineRef.current.has(name.toLowerCase())) {
        tutorSittingTaughtRef.current.add(name.toLowerCase());
      }
    }
    const checkpointDue = tutorSittingTaughtRef.current.size >= 2;
    setTutorSnapshot(parsed.snapshot);
    setTutorStep("session");
    setPhase("tutor");
    setGoal(parsed.snapshot.topic);
    setCanvasSyncError(null);
    if (parsed.snapshot.subskills.length > 0) {
      persistTutorSnapshot(parsed.snapshot);
    }
    return { ok: true, snapshot: parsed.snapshot, checkpointDue };
  }, []);

  const saveTutorCheckpoint = useCallback((toolArgs: unknown): SaveTutorResult => {
    const current = tutorSnapshotRef.current;
    if (!current || current.subskills.length === 0) {
      return { ok: false, error: "No skill map to save yet. Finish the diagnostic and call set_skill_map first." };
    }
    const parsed = parseSaveTutorArgs(toolArgs);
    if (parsed.ok === false) return { ok: false, error: parsed.error };
    const next: TutorSnapshot = {
      ...current,
      stage: "checkpoint",
      misconceptions: parsed.misconceptions.length > 0 ? parsed.misconceptions : current.misconceptions,
      updatedAt: Date.now(),
    };
    setTutorSnapshot(next);
    persistTutorSnapshot(next);
    agentContext?.logEmployeeActivity({
      area: "Tutor",
      action: `Checkpoint: ${next.topic}`,
      detail: parsed.summary,
    });
    return { ok: true, snapshot: next };
  }, [agentContext]);

  const recordIntakeAnswer = useCallback(() => {
    setIntakeQuestionsAnswered((count) => Math.min(count + 1, 2));
  }, []);

  const applyLiveCanvas = useCallback((toolArgs: unknown): ParseLiveCanvasResult => {
    const result = parseLiveCanvasToolArgsWithResult(toolArgs);
    if (result.ok === false) {
      console.warn("[learning] Canvas update rejected:", result.error, toolArgs);
      setCanvasSyncError(result.error);
      return result;
    }

    setLiveCanvas(result.payload);
    setSpec(null);
    setGenerateError(null);
    setCanvasSyncError(null);
    setCanvasUpdateVersion((v) => v + 1);
    if (phaseRef.current === "freeform" || phaseRef.current === "manager_coach") {
      setPhase(phaseRef.current);
    }
    if (result.payload.topic) {
      setGoal((prev) => prev || result.payload.topic);
    }

    const canvasPhase = phaseRef.current;
    if (
      agentContext &&
      (canvasPhase === "freeform" || canvasPhase === "manager_coach") &&
      result.payload.topic &&
      result.payload.topic !== lastLoggedCanvasTopicRef.current
    ) {
      lastLoggedCanvasTopicRef.current = result.payload.topic;
      agentContext.logEmployeeActivity({
        area: learningPhaseToActivityArea(canvasPhase),
        action: `Canvas updated: ${result.payload.topic}`,
        detail: result.payload.subtitle?.trim() || undefined,
      });
    }

    return result;
  }, [agentContext]);

  const generatePath = useCallback(async (goalText?: string) => {
    const trimmed = (goalText ?? goal).trim();
    if (!trimmed) {
      setGenerateError("Add a learning goal first.");
      return;
    }
    setGoal(trimmed);
    if (!isLiveConnected) {
      setLiveCanvas(null);
    }
    setIsGenerating(true);
    setGenerateError(null);

    await streamLearningPath(trimmed, {
      onSpec: (partial) => setSpec(partial),
      onDone: (final) => {
        setSpec(final);
        setIsGenerating(false);
      },
      onError: (message) => {
        setGenerateError(message);
        setIsGenerating(false);
      },
    });
  }, [goal, isLiveConnected]);

  const generatePersonalizedPath = useCallback(
    async (input: PersonalizationContext) => {
      if (!selectedTopic) {
        setGenerateError("Pick a topic first.");
        return;
      }

      setPersonalization(input);
      setPhase("generating");
      setPathResearchSources([]);
      setLiveCanvas(null);
      setIsGenerating(true);
      setGenerateError(null);

      try {
        const employeeMd = agentContext?.employeeMarkdown ?? "";

        const res = await fetch("/api/learning/generate-personalized-path", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topicId: selectedTopic.id,
            topicTitle: selectedTopic.title,
            answers: input.answers,
            summary: input.summary,
            employeeMd,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(
            typeof err.error === "string" ? err.error : "Could not build your path."
          );
        }

        const payload = (await res.json()) as LearningSpec & {
          pathResearchSources?: WebSearchSource[];
        };
        const { pathResearchSources: sources, ...fullSpec } = payload;
        const { contentSpec, knowledgeCheck: check } = extractKnowledgeCheckFromSpec(fullSpec);

        setPathResearchSources(Array.isArray(sources) ? sources : []);
        setSpec(contentSpec);
        setKnowledgeCheck(check);
        setPhase("path");
        setIsGenerating(false);
        setCoachActivity({ phase: "idle", message: null });

        agentContext?.logEmployeeActivity({
          area: "Learning path",
          action: `Path ready: ${selectedTopic.title}`,
          detail: formatIntakePersonalizationDetail(input.summary, input.answers),
        });

        setVoiceSessionRequest({
          topicTitle: selectedTopic.title,
          livePhase: "path",
          replaceExisting: true,
          kickoffText: buildPathReadyCoachSpeech(selectedTopic.title),
        });
      } catch (err) {
        setGenerateError(err instanceof Error ? err.message : "Could not build your path.");
        setPhase("intake");
        setIsGenerating(false);
      }
    },
    [selectedTopic, agentContext, setCoachActivity]
  );

  const beginAssessment = useCallback(() => {
    if (!knowledgeCheck || !selectedTopic) return;
    if (phaseRef.current === "assessment" || phaseRef.current === "complete") return;
    setPhase("assessment");

    agentContext?.logEmployeeActivity({
      area: "Learning path",
      action: `Started knowledge check: ${selectedTopic.title}`,
      detail: knowledgeCheck.question,
    });

    sendCoachTextRef.current?.(
      [
        "[The knowledge check is now on screen as four choices.]",
        "In one short sentence, invite them to select the best answer.",
        "Do not ask them to answer out loud. Do not name the correct choice. Do not call tools.",
      ].join(" ")
    );
  }, [agentContext, knowledgeCheck, selectedTopic, sendCoachTextRef]);

  const markPathComplete = useCallback(
    (feedback: string, takeaway?: string) => {
      if (!selectedTopic || phaseRef.current === "complete") return;
      const resolvedTakeaway = deriveCompletionTakeaway(
        takeaway,
        feedback,
        selectedTopic.title
      );
      setCompletionFeedback(feedback);
      setCompletionTakeaway(resolvedTakeaway);
      setPhase("complete");
      agentContext?.logEmployeeActivity({
        area: "Learning path",
        action: `Completed path: ${selectedTopic.title}`,
        detail: `Takeaway: ${resolvedTakeaway}. Coach pass note: ${feedback}`,
      });
    },
    [selectedTopic, agentContext]
  );


  const value = useMemo(
    () => ({
      goal,
      setGoal,
      phase,
      selectedTopic,
      personalization,
      knowledgeCheck,
      completionFeedback,
      completionTakeaway,
      intakeQuestionsAnswered,
      spec,
      pathResearchSources,
      liveCanvas,
      isGenerating,
      canvasUpdateVersion,
      canvasSyncError,
      generateError,
      generatePath,
      generatePersonalizedPath,
      selectTopic,
      startFreeform,
      startManagerCoach,
      startRehearse,
      tutorStep,
      tutorSnapshot,
      openTutorSetup,
      beginTutor,
      applyTutorScope,
      applySkillMap,
      saveTutorCheckpoint,
      managerCoachFocusEmployeeId,
      advancePhase,
      recordIntakeAnswer,
      applyLiveCanvas,
      isLiveConnected,
      setIsLiveConnected,
      coachActivity,
      setCoachActivity,
      voiceSessionRequest,
      clearVoiceSessionRequest,
      sendCoachTextRef,
      stopLiveLearnerConversationRef,
      beginAssessment,
      markPathComplete,
      returnToCoachHome,
    }),
    [
      goal,
      phase,
      selectedTopic,
      personalization,
      knowledgeCheck,
      completionFeedback,
      completionTakeaway,
      intakeQuestionsAnswered,
      spec,
      pathResearchSources,
      liveCanvas,
      isGenerating,
      canvasUpdateVersion,
      canvasSyncError,
      generateError,
      generatePath,
      generatePersonalizedPath,
      selectTopic,
      startFreeform,
      startManagerCoach,
      startRehearse,
      tutorStep,
      tutorSnapshot,
      openTutorSetup,
      beginTutor,
      applyTutorScope,
      applySkillMap,
      saveTutorCheckpoint,
      managerCoachFocusEmployeeId,
      advancePhase,
      recordIntakeAnswer,
      applyLiveCanvas,
      isLiveConnected,
      coachActivity,
      voiceSessionRequest,
      clearVoiceSessionRequest,
      beginAssessment,
      markPathComplete,
      returnToCoachHome,
    ]
  );

  return (
    <LearningSessionContext.Provider value={value}>
      {children}
    </LearningSessionContext.Provider>
  );
}

export function useLearningSession() {
  const ctx = useContext(LearningSessionContext);
  if (!ctx) {
    throw new Error("useLearningSession must be used within LearningSessionProvider");
  }
  return ctx;
}

export function useOptionalLearningSession() {
  return useContext(LearningSessionContext);
}
