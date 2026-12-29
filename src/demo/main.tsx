import "../styles/style.css";
import { createRoot } from "react-dom/client";
import {
  WorkspaceEligibilityPage,
  workspaceRequiresSelection,
} from "../shared/WorkspaceScopeControl";
import { type AccessContext } from "../shared/request";
import {
  postWorkshop,
  installWorkshopDemoTransport,
} from "../shared/stage-http";
import { configureDocumentLanguage, prepareLanguage } from "../i18n/locale";

const root = createRoot(document.getElementById("root")!);
configureDocumentLanguage();
void prepareLanguage()
  .then(async () => {
    const teamId =
      new URLSearchParams(location.search).get("teamId") ?? undefined;
    const context = await postWorkshop<AccessContext>(
      "access/context",
      {},
      { teamId },
    );
    if (!context.activeTeamId && context.workspaces.length === 0) {
      root.render(<WorkspaceEligibilityPage context={context} />);
      return;
    }
    if (
      !context.activeTeamId ||
      !context.permissions?.canRead ||
      (teamId && teamId !== context.activeTeamId)
    )
      throw new Error("Workshop access denied");
    if (
      context.readOnly ||
      !context.permissions.canEdit ||
      workspaceRequiresSelection(context)
    ) {
      const params = new URLSearchParams(location.search);
      params.delete("demo");
      params.delete("from");
      location.replace(
        import.meta.env.BASE_URL + (params.size ? "?" + params.toString() : ""),
      );
      return;
    }
    const [{ DemoPlayer }, { createCompetitionTransport }] = await Promise.all([
      import("./DemoPlayer"),
      import("./competition-transport"),
    ]);
    const transport = createCompetitionTransport(context);
    installWorkshopDemoTransport(transport.request);
    root.render(<DemoPlayer context={context} transport={transport} />);
  })
  .catch(() =>
    root.render(
      <main role="alert" className="workspace-eligibility-page">
        <h1>操作示範未能載入</h1>
        <a href={import.meta.env.BASE_URL}>返回工作台</a>
      </main>,
    ),
  );
