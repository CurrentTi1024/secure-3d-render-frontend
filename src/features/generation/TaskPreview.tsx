import { useWorkshopMedia } from "../../shared/workshop-media";
import { t } from "../../i18n/locale";
import { useState } from "react";
import { Modal } from "../../shared/components";
import { SixViewGallery, type PreviewView } from "../../shared/SixViewGallery";
import { assetPath } from "../../shared/workshop-flow";
import type { Task } from "../../shared/types";

export function TaskPreview({ task }: { task: Task }) {
  const [view, setView] = useState<PreviewView>();
  const media = useWorkshopMedia();
  const previewLabel = task.availableViews?.includes("iso")
    ? "多視角預覽"
    : "六視角預覽";
  const source = (id: PreviewView) =>
    media("/api/jobs/" + assetPath(task.id) + "/preview/" + id);

  return (
    <section
      className="workspace-panel task-preview"
      aria-label={t(previewLabel)}
    >
      <div className="task-preview-head">
        <h2>{t(previewLabel)}</h2>
        <small>{t("點選圖片可放大")}</small>
      </div>
      <SixViewGallery
        name={task.name}
        source={source}
        availableViews={task.availableViews}
        inline
        onOpen={setView}
      />
      {view && (
        <Modal
          title={task.name + " · " + t(previewLabel)}
          close={() => setView(undefined)}
          className="asset-six-modal"
        >
          <SixViewGallery
            name={task.name}
            source={source}
            initialView={view}
            availableViews={task.availableViews}
          />
        </Modal>
      )}
    </section>
  );
}
