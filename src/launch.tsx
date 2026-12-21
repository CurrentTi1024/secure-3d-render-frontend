import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { RouteError, WorkshopRouter } from "./WorkshopRouter";

const router = createBrowserRouter(
  [{ path: "*", element: <WorkshopRouter />, errorElement: <RouteError /> }],
  { basename: import.meta.env.BASE_URL },
);
createRoot(document.getElementById("root")!).render(
  <RouterProvider router={router} />,
);
