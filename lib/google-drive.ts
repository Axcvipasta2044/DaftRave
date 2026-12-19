const GOOGLE_DRIVE_HOSTS = new Set(["drive.google.com"]);
const GOOGLE_DRIVE_FILE_ID = /^[a-zA-Z0-9_-]{10,200}$/;

export function extractGoogleDriveFileId(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !GOOGLE_DRIVE_HOSTS.has(url.hostname.toLowerCase())) {
      return null;
    }

    const pathMatch = /^\/file\/d\/([a-zA-Z0-9_-]{10,200})(?:\/|$)/.exec(url.pathname);
    const fileId = pathMatch?.[1] ?? url.searchParams.get("id");
    return fileId && GOOGLE_DRIVE_FILE_ID.test(fileId) ? fileId : null;
  } catch {
    return null;
  }
}

export function buildGoogleDrivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function buildGoogleDriveFileUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}
