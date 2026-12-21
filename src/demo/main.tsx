import "../styles/style.css";
import { createRoot } from "react-dom/client";
import { configureDocumentLanguage, prepareLanguage } from "../i18n/locale";

const root = createRoot(document.getElementById("root")!);
configureDocumentLanguage();
void prepareLanguage()
  .then(() => import("./DemoPlayer"))
  .then(({ DemoPlayer }) => root.render(<DemoPlayer />))
  .catch(() =>
    root.render(
      <main role="alert">
        <h1>操作示範未能載入</h1>
        <a href={import.meta.env.BASE_URL}>返回工作台</a>
      </main>,
    ),
  );
