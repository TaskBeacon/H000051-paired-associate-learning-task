import { TrialBuilder, set_trial_context, type StimBank, type TaskSettings } from "psyflow-web";

import type { PairTrialSpec } from "./utils";

type PalSettings = TaskSettings & Record<string, unknown>;

type RunTrialOptions = {
  settings: PalSettings;
  stimBank: StimBank;
};

function numberSetting(settings: PalSettings, key: string, fallback: number): number {
  const parsed = Number(settings[key]);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function optionWord(options: string[], responseKey: string): string {
  const idx = Number(responseKey) - 1;
  return Number.isInteger(idx) && idx >= 0 && idx < options.length ? options[idx] : "";
}

export function runTrial(trial: TrialBuilder, spec: PairTrialSpec, options: RunTrialOptions): TrialBuilder {
  const settings = options.settings;
  const studyKeys = Array.isArray(settings.study_response_keys) ? settings.study_response_keys.map(String) : ["r", "u"];
  const testKeys = Array.isArray(settings.test_response_keys) ? settings.test_response_keys.map(String) : ["1", "2", "3", "4"];
  const fixationDuration = numberSetting(settings, "fixation_duration", 0.5);
  const studyDuration = numberSetting(settings, "study_duration", 1.5);
  const studyIti = numberSetting(settings, "study_iti_duration", 0.4);
  const testDuration = numberSetting(settings, "test_duration", 6.0);
  const testIti = numberSetting(settings, "test_iti_duration", 0.4);
  const feedbackDuration = numberSetting(settings, "practice_feedback_duration", 0.8);
  const keys = spec.trial_phase === "study" ? studyKeys : testKeys;
  const deadline = spec.trial_phase === "study" ? studyDuration : testDuration;
  const iti = spec.trial_phase === "study" ? studyIti : testIti;
  const fixationLabel = spec.trial_phase === "study" ? "study_fixation" : "test_fixation";
  const responseLabel = spec.trial_phase === "study" ? "study_pair" : "test_choice";

  const tr = settings.triggers as Record<string, number>;
  trial.setTrialState("subject_id",settings.subject_id);
  trial.setTrialState("run_mode",settings.preview_mode==="demo" ? "demo" : "human");
  trial.setTrialState("overall_seed",settings.overall_seed);
  trial.setTrialState("block_id", spec.block_id);
  trial.setTrialState("block_idx", spec.block_idx);
  trial.setTrialState("block_kind", spec.block_kind);
  trial.setTrialState("pair_id", spec.pair_id);
  trial.setTrialState("pair_relation", spec.pair_relation);
  trial.setTrialState("practice", spec.practice);
  trial.setTrialState("trial_phase", spec.trial_phase);
  trial.setTrialState("cue_word", spec.cue_word);
  trial.setTrialState("associate_word", spec.associate_word);
  trial.setTrialState("study_correct_key", spec.study_correct_key);
  trial.setTrialState("correct_key", spec.correct_key);
  trial.setTrialState("test_options", spec.test_options.join("|"));
  trial.setTrialState("trial_index_in_block", spec.trial_index_in_block);
  trial.setTrialState("stimulus_summary", spec.stimulus_summary);

  const fixation = trial.unit(fixationLabel).addStim(options.stimBank.get("fixation"));
  set_trial_context(fixation, {
    trial_id: trial.trial_id,
    phase: fixationLabel,
    deadline_s: fixationDuration,
    valid_keys: [],
    block_id: spec.block_id,
    condition_id: spec.pair_id,
    task_factors: { stage: fixationLabel, block_kind: spec.block_kind, pair_relation: spec.pair_relation, practice: spec.practice, pair_id: spec.pair_id },
    stim_id: "fixation"
  });
  fixation.show({ duration: fixationDuration, onset_trigger: tr[fixationLabel+"_onset"] }).to_dict();

  const response = trial.unit(responseLabel);
  if (spec.trial_phase === "study") {
    response.addStim(
      options.stimBank.get_and_format("study_cue_word", { word: spec.cue_word }),
      options.stimBank.get_and_format("study_associate_word", { word: spec.associate_word }),
      options.stimBank.get("study_prompt")
    );
  } else {
    response.addStim(
      options.stimBank.get_and_format("test_cue_word", { word: spec.cue_word }),
      ...spec.test_options.map((word, idx) => options.stimBank.get_and_format(`test_option_${idx + 1}`, { option_word: word })),
      options.stimBank.get("test_prompt")
    );
  }
  set_trial_context(response, {
    trial_id: trial.trial_id,
    phase: responseLabel,
    deadline_s: deadline,
    valid_keys: keys,
    block_id: spec.block_id,
    condition_id: spec.pair_id,
    task_factors: { stage: responseLabel, block_kind: spec.block_kind, pair_relation: spec.pair_relation, practice: spec.practice, pair_id: spec.pair_id, cue_word: spec.cue_word, associate_word: spec.associate_word, correct_key: spec.correct_key },
    stim_id: responseLabel
  });
  const timeout = tr[spec.trial_phase === "study" ? "study_timeout" : "response_timeout"];
  response.captureResponse({
    keys, correct_keys: [spec.correct_key], duration: deadline, terminate_on_response: true,
    onset_trigger: tr[spec.trial_phase+"_onset"],
    response_trigger: Object.fromEntries(keys.map(k=>[k,tr["response_"+k]])), timeout_trigger: timeout
  }).set_state({
    response_trigger: (s: import("psyflow-web").TrialSnapshot) => tr["response_"+s.units[responseLabel].response] ?? null,
    timeout_trigger: (s: import("psyflow-web").TrialSnapshot) => s.units[responseLabel].timeout_triggered ? timeout : null
  }).to_dict();

  if (spec.practice) {
    const feedback = trial.unit(`practice_${spec.trial_phase}_feedback`).addStim((snapshot) => {
      const responseKey = String(snapshot.units[responseLabel]?.response ?? "").toLowerCase();
      const responded = keys.includes(responseKey);
      const correct = responded && responseKey === spec.correct_key;
      const stimName = `practice_${spec.trial_phase}_feedback_${!responded ? "timeout" : correct ? "correct" : "incorrect"}`;
      return options.stimBank.get_and_format(stimName, { correct_relation: spec.pair_relation, correct_word: spec.associate_word, selected_word: optionWord(spec.test_options, responseKey), response_key: responseKey });
    });
    set_trial_context(feedback, {
      trial_id: trial.trial_id,
      phase: `practice_${spec.trial_phase}_feedback`,
      deadline_s: feedbackDuration,
      valid_keys: [],
      block_id: spec.block_id,
      condition_id: spec.pair_id,
      task_factors: { stage: `practice_${spec.trial_phase}_feedback`, pair_relation: spec.pair_relation, practice: true, pair_id: spec.pair_id },
      stim_id: `practice_${spec.trial_phase}_feedback`
    });
    feedback.show({ duration: feedbackDuration, onset_trigger: tr["practice_"+spec.trial_phase+"_feedback_onset"] }).to_dict();
  }

  const itiUnit = trial.unit(`${spec.trial_phase}_iti`).addStim(options.stimBank.get("fixation"));
  set_trial_context(itiUnit, {
    trial_id: trial.trial_id,
    phase: `${spec.trial_phase}_iti`,
    deadline_s: iti,
    valid_keys: [],
    block_id: spec.block_id,
    condition_id: spec.pair_id,
    task_factors: { stage: `${spec.trial_phase}_iti`, block_kind: spec.block_kind, pair_relation: spec.pair_relation, practice: spec.practice, pair_id: spec.pair_id },
    stim_id: "fixation"
  });
  itiUnit.show({ duration: iti, onset_trigger: tr[spec.trial_phase+"_iti_onset"] }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    const responseState = snapshot.units[responseLabel] ?? {};
    const responseKey = String(responseState.response ?? "").toLowerCase();
    const responded = keys.includes(responseKey);
    const responseRt = responded && typeof responseState.rt === "number" && Number.isFinite(responseState.rt) ? responseState.rt : null;
    const responseCorrect = responded && responseKey === spec.correct_key;
    helpers.setTrialState("responded", responded);
    helpers.setTrialState("response_key", responded ? responseKey : "");
    helpers.setTrialState("response_rt", responseRt);
    helpers.setTrialState("response_correct", responseCorrect);
    helpers.setTrialState("timed_out", !responded);
    helpers.setTrialState("selected_word", spec.trial_phase === "test" ? optionWord(spec.test_options, responseKey) : "");
    helpers.setTrialState("study_response_key", spec.trial_phase === "study" && responded ? responseKey : "");
    helpers.setTrialState("study_response_rt", spec.trial_phase === "study" ? responseRt : null);
    helpers.setTrialState("study_response_correct", spec.trial_phase === "study" ? responseCorrect : null);
    helpers.setTrialState("study_timed_out", spec.trial_phase === "study" ? !responded : null);
    helpers.setTrialState("test_response_key", spec.trial_phase === "test" && responded ? responseKey : "");
    helpers.setTrialState("test_response_rt", spec.trial_phase === "test" ? responseRt : null);
    helpers.setTrialState("test_response_correct", spec.trial_phase === "test" ? responseCorrect : null);
    helpers.setTrialState("test_timed_out", spec.trial_phase === "test" ? !responded : null);
  });

  return trial;
}

export { runTrial as run_trial };

export default runTrial;
