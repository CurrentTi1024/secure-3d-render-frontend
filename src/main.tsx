import "./styles/style.css";
import { configureDocumentLanguage, prepareLanguage } from "./i18n/locale";

configureDocumentLanguage();
void prepareLanguage().then(() => import("./launch"));
