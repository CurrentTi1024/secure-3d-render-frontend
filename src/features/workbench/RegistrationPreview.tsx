import { MediaEnlarge } from "../../shared/MediaEnlarge";
import { RobotLoading } from "../../shared/RobotRunner";
import { ProtectedThumbnail } from "../../shared/ProtectedThumbnail";
import { useWorkshopMedia } from "../../shared/workshop-media";
import { workshopHref } from "../../shared/workshop-path";
import { t } from "../../i18n/locale";
import { useEffect, useState } from "react";
import type { Asset, Draft, RequestFn } from "../../shared/types";
import { assetPath } from "../../shared/workshop-flow";
import { readRegistrationSelection } from "../../shared/registration";
import "../../styles/registration.css";

export function RegistrationPreview({
  request,
  query,
  production = false,
  teamId,
  expectedTeamId,
}: {
  request: RequestFn;
  query: URLSearchParams;
  production?: boolean;
  teamId?: string;
  expectedTeamId?: string;
}) {
  const selection = readRegistrationSelection(query);
  const id = selection?.id,
    version = selection?.version;
  const [asset, setAsset] = useState<Asset>();
  const [unavailable, setUnavailable] = useState(false);
  const media = useWorkshopMedia();
  useEffect(() => {
    if (!id || version === undefined) return;
    let canceled = false;
    setAsset(undefined);
    setUnavailable(false);
    void request<Draft>("drafts/" + assetPath(id))
      .then(({ asset: chosen }) => {
        if (canceled) return;
        if (
          chosen?.source === "assembly" &&
          chosen.editable &&
          chosen.version === version &&
          chosen.id === id
        )
          setAsset(chosen);
        else setUnavailable(true);
      })
      .catch(() => {
        if (!canceled) setUnavailable(true);
      });
    return () => {
      canceled = true;
    };
  }, [id, version, request]);

  return (
    <main className="registration-preview">
      <span>{t("ROBOTIC WORKSHOP · 本機整合預覽")}</span>
      <h1>{t("參賽提交")}</h1>
      {selection ? (
        <section className="selection-summary" aria-label={t("參賽組裝")}>
          {asset ? (
            <>
              {production ? (
                <ProtectedThumbnail
                  assetId={asset.id}
                  revision={asset.version}
                  teamId={teamId}
                  expectedTeamId={expectedTeamId}
                  name={asset.name}
                  availableViews={asset.availableViews}
                  enlarge
                />
              ) : (
                <span className="protected-thumbnail">
                  <MediaEnlarge
                    src={media(
                      "/api/preview/" +
                        assetPath(asset.id) +
                        "/iso?v=" +
                        asset.version,
                    )}
                    label={asset.name}
                    thumbnail
                  />
                </span>
              )}
              <div>
                <small>
                  {t("已挑選參賽組裝 · 版本")}
                  {asset.version}
                </small>
                <h2>{asset.name}</h2>
                <p>{t("已帶入報名頁，尚未送出。")}</p>
              </div>
            </>
          ) : unavailable ? (
            <p role="alert">{t("這個組裝或版本不可用，請重新挑選。")}</p>
          ) : (
            <RobotLoading label={t("正在核對所選組裝…")} />
          )}
        </section>
      ) : (
        <p>{t("先在 3D 工作臺完成並儲存組裝，再挑選要參賽的版本。")}</p>
      )}
      <a
        href={workshopHref(
          (selection ? "/models/assemblies" : "/") +
            (teamId ? "?teamId=" + encodeURIComponent(teamId) : ""),
        )}
      >
        {selection ? t("返回組裝模型") : t("開啟 3D 建模工作臺")}
      </a>
      <small>{t("這是本機導覽預覽，不會建立報名紀錄。")}</small>
    </main>
  );
}
