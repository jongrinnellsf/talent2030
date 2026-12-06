import { useState } from "react";
import { PATH_TOPICS } from "../../data/learning/pathTopics";
import {
  discardTutorSnapshot,
  findTutorSnapshot,
  loadTutorSnapshots,
  tutorOverallPercent,
  tutorTopicKey,
  type TutorSnapshot,
} from "../../data/learning/tutorState";
import { useLearningSession } from "../../context/LearningSessionContext";

export function TutorSetupStage() {
  const { beginTutor } = useLearningSession();
  const [snapshots, setSnapshots] = useState<TutorSnapshot[]>(() => loadTutorSnapshots());
  const [customTopic, setCustomTopic] = useState("");

  const startTopic = (topic: string) => {
    const saved = findTutorSnapshot(snapshots, topic);
    beginTutor(topic, saved ?? null);
  };

  const startOver = (snapshot: TutorSnapshot) => {
    setSnapshots(discardTutorSnapshot(snapshot.topic));
  };

  return (
    <div className="tutor-setup">
      <header className="topic-picker__header">
        <p className="topic-picker__eyebrow">Socratic tutor</p>
        <h2 className="topic-picker__title">What do you want to master?</h2>
        <p className="topic-picker__lead">
          First the setting gets specific, then a few voice questions place you. The canvas
          keeps a skill map for one or two subskills, and the checkpoint stays so you can
          continue later.
        </p>
      </header>

      {snapshots.length > 0 && (
        <section className="tutor-setup__saved" aria-label="Saved checkpoints">
          <h3 className="topic-picker__section-title">Continue</h3>
          <ul className="tutor-setup__saved-list">
            {snapshots.map((snapshot) => (
              <li key={tutorTopicKey(snapshot.topic)} className="tutor-setup__saved-item">
                <div className="tutor-setup__saved-copy">
                  <p className="tutor-setup__saved-title">{snapshot.topic}</p>
                  <p className="tutor-setup__saved-meta">
                    {tutorOverallPercent(snapshot.subskills)}%
                    {snapshot.focus ? ` · ${snapshot.focus}` : ""}
                  </p>
                  {snapshot.scope ? (
                    <p className="tutor-setup__saved-scope">{snapshot.scope}</p>
                  ) : null}
                </div>
                <div className="tutor-setup__saved-actions">
                  <button
                    type="button"
                    className="tutor-setup__continue"
                    data-tutor-continue={snapshot.topic}
                    onClick={() => beginTutor(snapshot.topic, snapshot)}
                  >
                    Continue
                  </button>
                  <button
                    type="button"
                    className="tutor-setup__discard"
                    data-tutor-start-over={snapshot.topic}
                    onClick={() => startOver(snapshot)}
                  >
                    Start over
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="topic-picker__grid" role="list">
        {PATH_TOPICS.map((topic) => {
          const saved = findTutorSnapshot(snapshots, topic.title);
          return (
            <button
              key={topic.id}
              type="button"
              role="listitem"
              data-tutor-topic={topic.id}
              className="topic-picker__card"
              onClick={() => startTopic(topic.title)}
            >
              <span className="topic-picker__card-title">
                {topic.title}
                {saved ? (
                  <>
                    {" "}
                    <span className="tutor-setup__saved-flag">Saved</span>
                  </>
                ) : null}
              </span>
              <span className="topic-picker__card-desc">{topic.description}</span>
            </button>
          );
        })}
      </div>

      <form
        className="tutor-setup__custom"
        onSubmit={(event) => {
          event.preventDefault();
          const title = customTopic.trim();
          if (!title) return;
          startTopic(title);
        }}
      >
        <label className="tutor-setup__label" htmlFor="tutor-custom-topic">
          Or name a topic
        </label>
        <div className="tutor-setup__custom-row">
          <input
            id="tutor-custom-topic"
            className="tutor-setup__input"
            value={customTopic}
            onChange={(event) => setCustomTopic(event.target.value)}
            placeholder="Performance calibration, COIN feedback…"
          />
          <button type="submit" className="tutor-setup__submit" disabled={!customTopic.trim()}>
            Start
          </button>
        </div>
      </form>
    </div>
  );
}
