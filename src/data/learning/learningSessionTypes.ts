import type { PathTopic } from "./pathTopics";

export type LearningPhase =
  | "select_topic"
  | "freeform"
  | "manager_coach"
  | "rehearse"
  | "intake"
  | "generating"
  | "path"
  | "assessment"
  | "complete"
  | "tutor";

export type LiveCoachPhase =
  | "freeform"
  | "manager_coach"
  | "intake"
  | "path"
  | "assessment"
  | "tutor";

export type TutorStep = "setup" | "session";

export type PersonalizationContext = {
  answers: [string, string];
  summary: string;
};

export type KnowledgeCheck = {
  question: string;
  choices: [string, string, string, string];
  correctIndex: number;
  explanation?: string;
};

export type SelectTopicPayload = PathTopic;
