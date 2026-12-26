import type { RouteBridge } from "../../shared/workshop-route";
import { Workbench } from "./Workbench";
export function ReadOnlyWorkbench({
  move,
  selectionRequired = false,
}: {
  move: RouteBridge["move"];
  selectionRequired?: boolean;
}) {
  const unavailable = () => {};
  return (
    <div data-testid="workspace-readonly-home" className="readonly-workbench">
      <Workbench
        readOnly
        selectionRequired={selectionRequired}
        canSubmitRegistration={false}
        waiting={0}
        busy={false}
        onImage={unavailable}
        onText={unavailable}
        onImport={unavailable}
        onAssembly={unavailable}
        onLibrary={(intent) => move({ kind: "page", tab: "library", intent })}
        onHistory={() => move({ kind: "page", tab: "assembly" })}
        onTasks={() => move({ kind: "page", tab: "tasks" })}
      />
    </div>
  );
}
