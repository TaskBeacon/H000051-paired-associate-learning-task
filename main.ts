import { StimBank, SubInfo, TaskSettings, TrialBuilder, mountTaskApp, next_trial_id, parsePsyflowConfig, reset_trial_counter, set_trial_context, type CompiledTrial } from "psyflow-web";

import { runTrial } from "./src/run_trial";
import { buildSessionPlan, summarizeTrials, type PairBlockPlan } from "./src/utils";

const TASK_ID = "H000051-paired-associate-learning-task";
const TASK_NAME = "Paired-Associate Learning Task";
const TASK_DESCRIPTION = "Browser companion for the canonical T000051 Paired-Associate Learning Task.";

type TaskSettingsView = TaskSettings & Record<string, unknown>;

async function loadConfig() {
  const response = await fetch(new URL("./config/config.yaml", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  return parsePsyflowConfig(await response.text(), import.meta.url);
}

function waitTrial(stimBank: StimBank, id: string, stimName: string, vars: Record<string, unknown> = {}, blockId = id): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: id, block_id: blockId, trial_index: -1, condition: id });
  const unit = trial.unit(stimName).addStim(Object.keys(vars).length > 0 ? stimBank.get_and_format(stimName, vars) : stimBank.get(stimName));
  set_trial_context(unit, { trial_id: trial.trial_id, phase: id, deadline_s: null, valid_keys: ["space"], block_id: blockId, condition_id: id, task_factors: { phase: id, ...vars }, stim_id: stimName });
  unit.waitAndContinue({ keys: ["space"] });
  trial.excludeFromReduced();
  return trial.build();
}

function summaryTrial(stimBank: StimBank, block: PairBlockPlan, stimName: string, vars: Record<string, unknown>): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: `${stimName}_${block.block_id}`, block_id: block.block_id, trial_index: -1, condition: stimName });
  const unit = trial.unit(stimName).addStim((_, runtime) => {
    const rows = runtime.getReducedRows().filter((row) => String(row.block_id ?? "") === block.block_id);
    return stimBank.get_and_format(stimName, { ...vars, ...summarizeTrials(rows) });
  });
  set_trial_context(unit, { trial_id: trial.trial_id, phase: stimName, deadline_s: null, valid_keys: ["space"], block_id: block.block_id, condition_id: stimName, task_factors: { phase: stimName, ...vars }, stim_id: stimName });
  unit.waitAndContinue({ keys: ["space"] });
  trial.excludeFromReduced();
  return trial.build();
}

function goodbyeTrial(stimBank: StimBank): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: "good_bye", block_id: "good_bye", trial_index: 9999, condition: "good_bye" });
  const unit = trial.unit("good_bye").addStim((_, runtime) => stimBank.get_and_format("good_bye_text", summarizeTrials(runtime.getReducedRows().filter(row => row.block_kind === "scored"))));
  set_trial_context(unit, { trial_id: trial.trial_id, phase: "good_bye", deadline_s: null, valid_keys: ["space"], block_id: "good_bye", condition_id: "good_bye", task_factors: { phase: "good_bye" }, stim_id: "good_bye_text" });
  unit.waitAndContinue({ keys: ["space"] });
  trial.excludeFromReduced();
  return trial.build();
}

function buildTrials(settings: TaskSettingsView, stimBank: StimBank): CompiledTrial[] {
  reset_trial_counter();
  const plan = buildSessionPlan(settings);
  const scoredBlocks = plan.filter((block) => block.block_kind === "scored");
  const trials: CompiledTrial[] = [waitTrial(stimBank, "instruction", "instruction_text")];

  for (const block of plan) {
    trials.push(waitTrial(stimBank, `block_intro_${block.block_id}`, "block_intro_text", { block_label: block.block_label, pair_count: block.pair_count }, block.block_id));
    for (const [trialIndex, spec] of block.trials.entries()) {
      const trial = new TrialBuilder({ trial_id: next_trial_id(), block_id: block.block_id, trial_index: trialIndex, condition: `${spec.pair_id}_${spec.trial_phase}` });
      runTrial(trial, spec, { settings, stimBank });
      trials.push(trial.build());
    }
    if (block.block_kind === "practice") {
      trials.push(summaryTrial(stimBank, block, "practice_break_text", {}));
    } else {
      const blockNum = scoredBlocks.findIndex((item) => item.block_id === block.block_id) + 1;
      trials.push(summaryTrial(stimBank, block, "block_break_text", { block_num: blockNum, total_blocks: scoredBlocks.length }));
    }
  }

  trials.push(goodbyeTrial(stimBank));
  return trials;
}

export async function main(root: HTMLElement): Promise<unknown> {
  const parsed = await loadConfig();
  const settings = TaskSettings.from_dict(parsed.task_config) as TaskSettingsView;
  settings.triggers = parsed.trigger_config;
  const subInfo = new SubInfo(parsed.subform_config);
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({ root, task_id: TASK_ID, task_name: TASK_NAME, task_description: TASK_DESCRIPTION, settings, subInfo, stimBank, buildTrials: () => buildTrials(settings, stimBank) });
}

export default main;
