const MIME_TYPES: Record<string, string> = {
  csv: "text/csv",
  json: "application/json",
  txt: "text/plain",
};

export type DownloadResult = "saved" | "cancelled" | "failed";

// The save picker lets the user choose the folder (WebView2/Chromium); the anchor
// keeps older engines working by falling back to the default download folder.
// "cancelled" means the user closed the picker: callers stay silent, no toast.
export async function downloadBlob(blob: Blob, filename: string): Promise<DownloadResult> {
  const picker = window.showSaveFilePicker;
  if (picker) {
    try {
      const extension = filename.split(".").pop() ?? "";
      const handle = await picker({
        suggestedName: filename,
        types: [
          {
            description: extension.toUpperCase(),
            accept: { [MIME_TYPES[extension] ?? blob.type]: [`.${extension}`] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return "saved";
    } catch (error) {
      // the user closing the dialog must not trigger a second download
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      console.error("save picker failed, falling back to anchor download", error);
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    try {
      anchor.click();
    } finally {
      URL.revokeObjectURL(url);
    }
    return "saved";
  } catch (error) {
    console.error("download failed", error);
    return "failed";
  }
}
