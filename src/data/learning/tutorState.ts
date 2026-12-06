export type TutorLevel = 0 | 1 | 2 | 3 | 4 | 5;

export type TutorStage = "scope" | "diagnostic" | "teaching" | "checkpoint";

export type TutorSubskill = {
  name: string;
  level: TutorLevel;
  note?: string;
};

export type TutorSnapshot = {
  topic: string;
  /** Setting the learner confirmed. Empty until set_tutor_scope. */
  scope: string;
  /** The version of the topic this lesson is not about. */
  excluded: string;
  subskills: TutorSubskill[];
  focus: string;
  worked: string[];
  misconceptions: string[];
  stage: TutorStage;
  updatedAt: number;
};

export const TUTOR_LEVEL_LABELS: Record<TutorLevel, string> = {
  0: "Unaware",
  1: "Heard of it",
  2: "Can follow",
  3: "With help",
  4: "Independent",
  5: "Can teach",
};

const STORAGE_KEY = "talent2030.socratic-tutor";
const MAX_STORED = 4;
const MAX_SUBSKILLS = 6;
const MIN_SUBSKILLS = 2;

export function normalizeTutorTopic(topic: string): string {
  return topic.trim().replace(/\s+/g, " ");
}

export function tutorTopicKey(topic: string): string {
  return normalizeTutorTopic(topic).toLowerCase();
}

export function tutorOverallPercent(subskills: TutorSubskill[]): number {
  if (subskills.length === 0) return 0;
  const sum = subskills.reduce((total, skill) => total + skill.level, 0);
  return Math.round((sum / (subskills.length * 5)) * 100);
}

export function findTutorSnapshot(
  snapshots: TutorSnapshot[],
  topic: string
): TutorSnapshot | undefined {
  const key = tutorTopicKey(topic);
  return snapshots.find((snapshot) => tutorTopicKey(snapshot.topic) === key);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readLevel(value: unknown): TutorLevel | null {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : NaN;
  if (!Number.isFinite(num)) return null;
  return Math.min(5, Math.max(0, Math.round(num))) as TutorLevel;
}

function readStringList(value: unknown, maxItems: number, maxLen: number): string[] {
  const source = Array.isArray(value)
    ? value
    : typeof value === "string" && value.trim()
      ? [value]
      : [];
  const items: string[] = [];
  for (const entry of source) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.replace(/\s+/g, " ").trim();
    if (!trimmed) continue;
    items.push(trimmed.slice(0, maxLen));
    if (items.length >= maxItems) break;
  }
  return items;
}

function matchSubskill(name: string, subskills: TutorSubskill[]): string | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  return subskills.find((skill) => skill.name.toLowerCase() === key)?.name ?? null;
}

function coerceSubskills(value: unknown): TutorSubskill[] | null {
  if (!Array.isArray(value)) return null;
  const subskills: TutorSubskill[] = [];
  for (const entry of value) {
    const record = asRecord(entry);
    if (!record) continue;
    const name =
      typeof record.name === "string"
        ? normalizeTutorTopic(record.name)
        : "";
    const level = readLevel(record.level);
    if (!name || level == null) continue;
    const note =
      typeof record.note === "string" ? record.note.replace(/\s+/g, " ").trim() : "";
    subskills.push({
      name: name.slice(0, 80),
      level,
      ...(note ? { note: note.slice(0, 160) } : {}),
    });
    if (subskills.length >= MAX_SUBSKILLS) break;
  }
  return subskills.length >= MIN_SUBSKILLS ? subskills : null;
}

function coerceStoredSnapshot(value: unknown): TutorSnapshot | null {
  const record = asRecord(value);
  if (!record) return null;
  const topic = typeof record.topic === "string" ? normalizeTutorTopic(record.topic) : "";
  const subskills = coerceSubskills(record.subskills);
  if (!topic || !subskills) return null;
  const focus = matchSubskill(
    typeof record.focus === "string" ? record.focus : "",
    subskills
  );
  const stage: TutorStage =
    record.stage === "scope" ||
    record.stage === "diagnostic" ||
    record.stage === "teaching" ||
    record.stage === "checkpoint"
      ? record.stage
      : "teaching";
  const scope = typeof record.scope === "string" ? record.scope.replace(/\s+/g, " ").trim() : "";
  const excluded =
    typeof record.excluded === "string" ? record.excluded.replace(/\s+/g, " ").trim() : "";
  const worked = readStringList(record.worked, MAX_SUBSKILLS, 80)
    .map((name) => matchSubskill(name, subskills))
    .filter((name): name is string => Boolean(name));
  return {
    topic,
    scope: scope.slice(0, 220),
    excluded: excluded.slice(0, 160),
    subskills,
    focus: focus ?? subskills[0].name,
    worked,
    misconceptions: readStringList(record.misconceptions, 6, 160),
    stage,
    updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
  };
}

export function loadTutorSnapshots(): TutorSnapshot[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const snapshots: TutorSnapshot[] = [];
    for (const item of parsed) {
      const snapshot = coerceStoredSnapshot(item);
      if (snapshot) snapshots.push(snapshot);
    }
    return snapshots.slice(0, MAX_STORED);
  } catch {
    return [];
  }
}

export function persistTutorSnapshot(snapshot: TutorSnapshot): TutorSnapshot[] {
  const next = [
    snapshot,
    ...loadTutorSnapshots().filter(
      (item) => tutorTopicKey(item.topic) !== tutorTopicKey(snapshot.topic)
    ),
  ].slice(0, MAX_STORED);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Quota or private mode: the in-memory map still updates.
  }
  return next;
}

export function discardTutorSnapshot(topic: string): TutorSnapshot[] {
  const next = loadTutorSnapshots().filter(
    (item) => tutorTopicKey(item.topic) !== tutorTopicKey(topic)
  );
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures; the setup list reloads from memory on the next read.
  }
  return next;
}

export type SkillMapParseResult =
  | { ok: true; snapshot: TutorSnapshot; taughtThisCall: string[] }
  | { ok: false; error: string };

export function parseSkillMapArgs(
  toolArgs: unknown,
  previous: TutorSnapshot | null
): SkillMapParseResult {
  const record = asRecord(toolArgs);
  if (!record) return { ok: false, error: "Skill map payload must be an object." };

  const topic = normalizeTutorTopic(
    typeof record.topic === "string" && record.topic.trim()
      ? record.topic
      : previous?.topic ?? ""
  );
  if (!topic) return { ok: false, error: "topic is required." };

  const sameTopic = previous != null && tutorTopicKey(previous.topic) === tutorTopicKey(topic);
  const scope = sameTopic ? previous.scope.trim() : "";
  if (!scope) {
    return {
      ok: false,
      error:
        "Scope is not locked. Call set_tutor_scope first with the setting they confirmed and the version you are leaving out. Do not assume a default, such as an academic LMS when they may mean corporate training.",
    };
  }

  const subskills = coerceSubskills(record.subskills);
  if (!subskills) {
    return {
      ok: false,
      error: `subskills must be ${MIN_SUBSKILLS}–${MAX_SUBSKILLS} items with name and level 0–5.`,
    };
  }

  const requestedFocus =
    typeof record.focus === "string" ? matchSubskill(record.focus, subskills) : null;
  const previousFocus =
    previous && tutorTopicKey(previous.topic) === tutorTopicKey(topic)
      ? matchSubskill(previous.focus, subskills)
      : null;
  const focus =
    requestedFocus ??
    previousFocus ??
    [...subskills].sort((a, b) => a.level - b.level)[0]?.name ??
    subskills[0].name;

  const isPlacement = !sameTopic || previous.subskills.length === 0;
  const incoming = readStringList(record.worked, MAX_SUBSKILLS, 80)
    .map((name) => matchSubskill(name, subskills))
    .filter((name): name is string => Boolean(name));

  const worked = isPlacement
    ? []
    : subskills
        .map((skill) => skill.name)
        .filter(
          (name) =>
            incoming.some((item) => item.toLowerCase() === name.toLowerCase()) ||
            (previous?.worked ?? []).some((item) => item.toLowerCase() === name.toLowerCase())
        );

  const taughtThisCall = isPlacement
    ? []
    : incoming.filter(
        (name, index) =>
          incoming.findIndex((item) => item.toLowerCase() === name.toLowerCase()) === index
      );

  return {
    ok: true,
    taughtThisCall,
    snapshot: {
      topic,
      scope,
      excluded: sameTopic ? (previous?.excluded ?? "") : "",
      subskills,
      focus,
      worked,
      misconceptions: sameTopic ? previous.misconceptions : [],
      stage: "teaching",
      updatedAt: Date.now(),
    },
  };
}

export function skillMapCoachNote(snapshot: TutorSnapshot, checkpointDue: boolean): string {
  if (checkpointDue) {
    const taught = snapshot.worked.join(", ") || snapshot.focus;
    return `Map updated. This sitting has already worked two subskills (${taught}). Call save_tutor_session now with a one-sentence summary of the weakest area and any misconceptions. Do not start another subskill. After it succeeds, name the weakest area in one sentence and say this checkpoint is saved. Then stop. If you already said that, do not say it again.`;
  }
  if (snapshot.worked.length === 0) {
    return `Diagnostic map is on the canvas for ${snapshot.topic}. Scope: ${snapshot.scope}. Leave out: ${snapshot.excluded || "the other common meaning"}. Every subskill must fit that scope. Proposed focus: ${snapshot.focus}. If you have not already offered a starting point this turn, do so in one sentence and let them override. Do not repeat yourself. Do not teach yet.`;
  }
  return `Map updated. Focus: ${snapshot.focus}. If you have not already asked a question this turn, ask exactly one about that subskill, then stop. If you already asked it, say nothing more. Do not explain the answer.`;
}

export const SAVE_TUTOR_SUCCESS_NOTE =
  "Checkpoint saved. If you have not already said it, name the weakest area in one sentence and say they can continue this topic later. Then stop. Do not repeat yourself. Do not ask another question.";

export function parseSaveTutorArgs(
  toolArgs: unknown
): { ok: true; summary: string; misconceptions: string[] } | { ok: false; error: string } {
  const record = asRecord(toolArgs);
  if (!record) return { ok: false, error: "Save payload must be an object." };
  const summary =
    typeof record.summary === "string" ? record.summary.replace(/\s+/g, " ").trim() : "";
  if (!summary) return { ok: false, error: "summary is required." };
  return {
    ok: true,
    summary: summary.slice(0, 280),
    misconceptions: readStringList(record.misconceptions, 6, 160),
  };
}

export function formatTutorSnapshotForPrompt(snapshot: TutorSnapshot): string {
  const lines = snapshot.subskills.map((skill) => {
    const focusMark =
      skill.name.toLowerCase() === snapshot.focus.trim().toLowerCase() ? " (current focus)" : "";
    const note = skill.note ? ` Note: ${skill.note}` : "";
    return `- ${skill.name}: ${skill.level}/5 ${TUTOR_LEVEL_LABELS[skill.level]}${focusMark}.${note}`;
  });
  const taught = snapshot.worked.length > 0 ? snapshot.worked.join(", ") : "none yet";
  const gaps =
    snapshot.misconceptions.length > 0 ? snapshot.misconceptions.join("; ") : "none recorded";
  return [
    `Topic: ${snapshot.topic}`,
    `Scope: ${snapshot.scope || "not locked"}`,
    snapshot.excluded ? `Leave out: ${snapshot.excluded}` : "",
    `Overall: ${tutorOverallPercent(snapshot.subskills)}%`,
    `Focus: ${snapshot.focus}`,
    `Already taught in earlier sittings: ${taught}`,
    `Misconceptions: ${gaps}`,
    ...lines,
    "Stay inside the scope. Do not teach the excluded setting.",
    "This sitting starts with a fresh cap of two subskills. The worked array on set_skill_map lists only subskills you teach now. Do not copy earlier sittings into it.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseTutorScopeArgs(
  toolArgs: unknown,
  previous: TutorSnapshot | null
): { ok: true; snapshot: TutorSnapshot } | { ok: false; error: string } {
  const record = asRecord(toolArgs);
  if (!record) return { ok: false, error: "Scope payload must be an object." };
  const topic = normalizeTutorTopic(
    typeof record.topic === "string" && record.topic.trim()
      ? record.topic
      : previous?.topic ?? ""
  );
  const scope = typeof record.scope === "string" ? record.scope.replace(/\s+/g, " ").trim() : "";
  const excluded =
    typeof record.excluded === "string" ? record.excluded.replace(/\s+/g, " ").trim() : "";
  if (!topic) return { ok: false, error: "topic is required." };
  if (previous && previous.subskills.length > 0 && tutorTopicKey(previous.topic) === tutorTopicKey(topic)) {
    return {
      ok: false,
      error: "Scope is already locked and the skill map is on the canvas. Stay inside it.",
    };
  }
  if (scope.split(/\s+/).length < 8 || tutorTopicKey(scope) === tutorTopicKey(topic)) {
    return {
      ok: false,
      error:
        "Scope is still too broad. Name the setting and who it is for in one sentence of at least eight words. Do not restate the topic title.",
    };
  }
  if (excluded.split(/\s+/).length < 2) {
    return {
      ok: false,
      error:
        "excluded is required. Name the version of the topic this lesson is not about, such as a university course catalog when the scope is corporate training.",
    };
  }
  return {
    ok: true,
    snapshot: {
      topic,
      scope: scope.slice(0, 220),
      excluded: excluded.slice(0, 160),
      subskills: [],
      focus: "",
      worked: [],
      misconceptions: [],
      stage: "diagnostic",
      updatedAt: Date.now(),
    },
  };
}

export const TUTOR_SCOPE_LOCKED_NOTE =
  "Scope is on the canvas. Do not reopen it. If you have not already started the diagnostic this turn, say you will ask a few questions about this setting only, then ask question 1. If you already asked question 1, do not ask it again. Do not teach. Do not call set_skill_map until those questions are answered. Subskills must fit the scope and must not belong to the excluded setting.";

export function emptyTutorSnapshot(topic: string): TutorSnapshot {
  return {
    topic: normalizeTutorTopic(topic),
    scope: "",
    excluded: "",
    subskills: [],
    focus: "",
    worked: [],
    misconceptions: [],
    stage: "scope",
    updatedAt: Date.now(),
  };
}
