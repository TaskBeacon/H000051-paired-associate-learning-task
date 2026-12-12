import {buildSessionPlan,summarizeTrials} from "../src/utils";

it("matches the native recognition plan and handles empty summaries",()=>{
  expect(buildSessionPlan({overall_seed:51051}).map(b=>b.trials.map(x=>x.correct_key).join("")))
    .toEqual(["rururuurur3133123244","ruruurruru1231341332","uurrururur1342323132"]);
  expect(summarizeTrials([]).test_rt_label).toBe("N/A");
  expect(()=>buildSessionPlan({practice_pairs:2})).toThrow();
});
