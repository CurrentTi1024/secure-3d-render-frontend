export const SCENE_HISTORY_LIMIT = 40;
type Rows<T> = T[];
export type SceneHistory<T> = {
  past: Rows<T>[];
  present: Rows<T>;
  future: Rows<T>[];
  group?: string;
};
export type SceneHistoryAction<T> =
  | { type: "reset"; rows: Rows<T> }
  | { type: "restore"; snapshot: SceneHistory<T> }
  | { type: "edit"; update: (rows: Rows<T>) => Rows<T>; group?: string }
  | { type: "undo" | "redo" };

export function newSceneHistory<T>(rows: Rows<T> = []): SceneHistory<T> {
  return { past: [], present: rows, future: [] };
}

/** Scene values contain placement, metadata IDs, original pins and joints, not
 * raw storage objects or camera state. Updates must be immutable and pure. */
function sameScene<T>(left: Rows<T>, right: Rows<T>) {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}
export function sceneHistoryReducer<T>(
  state: SceneHistory<T>,
  action: SceneHistoryAction<T>,
): SceneHistory<T> {
  switch (action.type) {
    case "reset":
      return newSceneHistory(action.rows);
    case "restore":
      return action.snapshot;
    case "edit": {
      const next = action.update(state.present);
      if (sameScene(next, state.present)) return state;
      const coalesced =
        action.group !== undefined && action.group === state.group;
      if (coalesced && state.past.length && sameScene(next, state.past.at(-1)!))
        return {
          past: state.past.slice(0, -1),
          present: next,
          future: [],
        };
      return {
        past: coalesced
          ? state.past
          : [...state.past, state.present].slice(-SCENE_HISTORY_LIMIT),
        present: next,
        future: [],
        group: action.group,
      };
    }
    case "undo": {
      const previous = state.past.at(-1);
      if (!previous) return state;
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future].slice(0, SCENE_HISTORY_LIMIT),
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        past: [...state.past, state.present].slice(-SCENE_HISTORY_LIMIT),
        present: next,
        future: state.future.slice(1),
      };
    }
  }
}
