import {
  TUTOR_LEVEL_LABELS,
  tutorOverallPercent,
  type TutorSnapshot,
} from "../../data/learning/tutorState";

type SkillMapCanvasProps = {
  snapshot: TutorSnapshot | null;
  topicFallback?: string;
};

export function SkillMapCanvas({ snapshot, topicFallback }: SkillMapCanvasProps) {
  const topic = snapshot?.topic || topicFallback || "This topic";
  const subskills = snapshot?.subskills ?? [];

  if (subskills.length === 0) {
    const scope = snapshot?.scope?.trim() ?? "";
    return (
      <div
        className="skill-map skill-map--placing"
        data-skill-map={scope ? "placing" : "scope"}
      >
        <p className="skill-map__eyebrow">Socratic tutor</p>
        <h2 className="skill-map__title">{topic}</h2>
        <p className="skill-map__lead">
          {scope
            ? "Placing what you already know inside this setting. Answer out loud, one question at a time."
            : "Which version of this topic? The lesson stays broad until the setting is specific."}
        </p>
        {scope ? <p className="skill-map__scope">{scope}</p> : null}
        {scope && snapshot?.excluded ? (
          <p className="skill-map__excluded">Not this lesson: {snapshot.excluded}</p>
        ) : null}
      </div>
    );
  }

  const focusKey = snapshot?.focus.trim().toLowerCase() ?? "";
  const percent = tutorOverallPercent(subskills);

  return (
    <div className="skill-map" data-skill-map="ready">
      <header className="skill-map__header">
        <p className="skill-map__eyebrow">Skill map</p>
        <h2 className="skill-map__title">{topic}</h2>
        {snapshot?.scope ? <p className="skill-map__scope">{snapshot.scope}</p> : null}
        {snapshot?.excluded ? (
          <p className="skill-map__excluded">Not this lesson: {snapshot.excluded}</p>
        ) : null}
        <p className="skill-map__overall">
          <span className="skill-map__percent">{percent}%</span>
          <span>overall</span>
        </p>
        {snapshot?.stage === "checkpoint" && (
          <p className="skill-map__checkpoint" role="status">
            Checkpoint saved. You can continue this topic later.
          </p>
        )}
      </header>
      <ul className="skill-map__list">
        {subskills.map((skill) => {
          const isFocus = skill.name.trim().toLowerCase() === focusKey;
          return (
            <li
              key={skill.name}
              className={`skill-map__row${isFocus ? " skill-map__row--focus" : ""}`}
              data-skill={skill.name}
              data-level={skill.level}
            >
              <div className="skill-map__row-head">
                <span className="skill-map__name">
                  {skill.name}
                  {isFocus ? <span className="skill-map__focus">Focus</span> : null}
                </span>
                <span className="skill-map__level">
                  {TUTOR_LEVEL_LABELS[skill.level]} · {skill.level}/5
                </span>
              </div>
              <div
                className="skill-map__track"
                role="meter"
                aria-label={skill.name}
                aria-valuemin={0}
                aria-valuemax={5}
                aria-valuenow={skill.level}
                aria-valuetext={TUTOR_LEVEL_LABELS[skill.level]}
              >
                <div
                  className="skill-map__fill"
                  style={{ width: `${(skill.level / 5) * 100}%` }}
                />
              </div>
              {skill.note ? <p className="skill-map__note">{skill.note}</p> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
