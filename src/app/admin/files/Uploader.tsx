"use client";

import { useState } from "react";
import { btnPrimary } from "@/components/ui";
import { finishUpload, startUpload } from "../actions";

/** Files go from the browser straight to R2 with a short-lived signed URL, so size limits on the host don't apply. */
export function Uploader() {
  const [status, setStatus] = useState("");
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(list);
    for (const [i, file] of files.entries()) {
      setStatus(`Uploading ${i + 1} of ${files.length}: ${file.name}`);
      try {
        const u = await startUpload(file.name, file.type, file.size);
        const res = await fetch(u.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": u.contentType || "application/octet-stream" } });
        if (!res.ok) throw new Error(`R2 said ${res.status}`);
        await finishUpload({ key: u.key, publicUrl: u.publicUrl, name: file.name, contentType: file.type, size: file.size });
      } catch (e) {
        setStatus(`${file.name} didn't upload (${(e as Error).message}).`);
        return;
      }
    }
    setStatus("All done.");
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      <label className={`${btnPrimary} cursor-pointer`}>
        Upload files
        <input type="file" multiple className="sr-only" onChange={(e) => upload(e.target.files)} />
      </label>
      <span className="text-sm text-muted" role="status">{status}</span>
    </div>
  );
}
