import { FixtureIdentityGate } from "./fixtures/FixtureIdentityGate";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { RouteError, WorkshopRouter } from "./WorkshopRouter";
import { WorkshopIssueToast } from "./shared/WorkshopIssueToast";

const router = createBrowserRouter(
  [{ path: "*", element: <WorkshopRouter />, errorElement: <RouteError /> }],
  { basename: import.meta.env.BASE_URL },
);
createRoot(document.getElementById("root")!).render(
  <>
    <FixtureIdentityGate>
      <RouterProvider router={router} />
    </FixtureIdentityGate>
    <WorkshopIssueToast />
  </>,
);
