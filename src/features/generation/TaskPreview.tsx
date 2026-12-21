import { useWorkshopMedia } from "../../shared/workshop-media";
import { t } from "../../i18n/locale";
import { useState } from "react";
import { Modal } from "../../shared/components";
import { SixViewGallery, type OrthoView } from "../../shared/SixViewGallery";
import { assetPath } from "../../shared/workshop-flow";
import type { Task } from "../../shared/types";

export function TaskPreview({ task }: { task: Task }) {
  const [view, setView] = useState<OrthoView>();
  const media = useWorkshopMedia();
  const source = (id: OrthoView) =>
    media("/api/jobs/" + assetPath(task.id) + "/preview/" + id);

  return (
    <section
      className="workspace-panel task-preview"
      aria-label={t("六向預覽")}
    >
      <div className="task-preview-head">
        <h2>{t("六視角預覽")}</h2>
        <small>{t("點選圖片可放大")}</small>
      </div>
      <SixViewGallery
        name={task.name}
        source={source}
        inline
        onOpen={setView}
      />
      {view && (
        <Modal
          title={task.name + " " + t("· 六視角預覽")}
          close={() => setView(undefined)}
          className="asset-six-modal"
        >
          <SixViewGallery name={task.name} source={source} initialView={view} />
        </Modal>
      )}
    </section>
  );
}
