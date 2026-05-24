import { useState, useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { useSettingsStore } from "../../store/settingsStore";

const FOLDER_PREFIX = "folder:";

function resolvedPreviewSrc(petPath: string, folderSample: string | null): string {
  if (petPath === "bundled" || petPath === "") return "/assets/pets/default_pet.png";
  if (petPath.startsWith(FOLDER_PREFIX)) {
    // folderSample is already a data URL returned from Rust
    return folderSample ?? "/assets/pets/default_pet.png";
  }
  if (petPath.startsWith("http") || petPath.startsWith("data:")) return petPath;
  return convertFileSrc(petPath);
}

export default function PetPicker() {
  const { settings, updateSetting } = useSettingsStore();
  const [urlInput, setUrlInput] = useState("");
  const [folderSample, setFolderSample] = useState<string | null>(null);

  const petPath = settings.pet_image_path;
  const isFolder = petPath.startsWith(FOLDER_PREFIX);
  const folderPath = isFolder ? petPath.slice(FOLDER_PREFIX.length) : null;

  // Load a sample image whenever the folder path changes
  useEffect(() => {
    if (!folderPath) { setFolderSample(null); return; }
    invoke<string | null>("get_random_pet_image", { folder: folderPath })
      .then((p) => setFolderSample(p));
  }, [folderPath]);

  const previewSrc = resolvedPreviewSrc(petPath, folderSample);

  const handleBrowseFile = async () => {
    const path = await open({
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] }],
    });
    if (path) updateSetting("pet_image_path", path as string);
  };

  const handleBrowseFolder = async () => {
    const path = await open({ directory: true, multiple: false });
    if (path) updateSetting("pet_image_path", FOLDER_PREFIX + (path as string));
  };

  const handleUrlApply = () => {
    if (urlInput.trim()) {
      updateSetting("pet_image_path", urlInput.trim());
      setUrlInput("");
    }
  };

  const handleReset = () => updateSetting("pet_image_path", "bundled");

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-gray-700">Pet Image</h3>

      {/* Preview */}
      <div className="flex items-center gap-4">
        <img
          src={previewSrc}
          alt="Pet preview"
          className="w-20 h-20 object-contain rounded-xl border border-gray-200 bg-gray-50"
          onError={(e) => { (e.target as HTMLImageElement).src = "/assets/pets/default_pet.png"; }}
        />
        <div className="text-xs text-gray-500 break-all max-w-xs">
          {petPath === "bundled"
            ? "Default pet"
            : isFolder
            ? <>
                <span className="font-medium text-gray-700">Folder: </span>
                {folderPath}
                <br />
                <span className="text-gray-400">Random image picked per card</span>
              </>
            : petPath}
        </div>
      </div>

      {/* Local file / folder */}
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={handleBrowseFile}
          className="px-4 py-2 bg-white border border-gray-200 hover:[border-color:var(--accent-border)] text-gray-700 rounded-lg text-sm font-medium transition-colors"
        >
          Browse File…
        </button>
        <button
          onClick={handleBrowseFolder}
          className="px-4 py-2 bg-white border border-gray-200 hover:[border-color:var(--accent-border)] text-gray-700 rounded-lg text-sm font-medium transition-colors"
        >
          Browse Folder…
        </button>
        <button
          onClick={handleReset}
          className="px-4 py-2 bg-white border border-gray-200 hover:border-red-200 text-gray-500 rounded-lg text-sm transition-colors"
        >
          Reset Default
        </button>
      </div>

      {/* URL */}
      <div className="flex gap-2">
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="Or paste an image URL…"
          className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus-accent"
          onKeyDown={(e) => e.key === "Enter" && handleUrlApply()}
        />
        <button
          onClick={handleUrlApply}
          className="px-3 py-2 btn-accent rounded-lg text-sm transition-colors"
        >
          Apply
        </button>
      </div>
    </div>
  );
}
