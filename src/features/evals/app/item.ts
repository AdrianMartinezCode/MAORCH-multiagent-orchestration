// The item `get_eval_item` hands the judge is built by a rule of the domain;
// this keeps the old callers until the entry points move.
export {
  buildItem,
  type ItemSource,
  type ItemTask,
  isLabeller,
  JUDGE_AGENT,
  LABELLER_AGENT,
  parseItemRef,
} from "../domain/model/eval-item.ts";
