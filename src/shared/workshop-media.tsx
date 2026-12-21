import { createContext, useContext, type ReactNode } from "react";

export type WorkshopMediaResolver = (path: string) => string;
const sameOriginMedia: WorkshopMediaResolver = (path) => path;
const MediaContext = createContext<WorkshopMediaResolver>(sameOriginMedia);

export function WorkshopMediaProvider({
  resolve,
  children,
}: {
  resolve: WorkshopMediaResolver;
  children: ReactNode;
}) {
  return (
    <MediaContext.Provider value={resolve}>{children}</MediaContext.Provider>
  );
}

export function useWorkshopMedia() {
  return useContext(MediaContext);
}
