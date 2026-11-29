import { notFound } from "next/navigation";
import PreviewLogadoClient from "./PreviewLogadoClient";

export default function PreviewLogado() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PreviewLogadoClient />;
}
