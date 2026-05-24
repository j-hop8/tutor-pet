import { convertFileSrc } from "@tauri-apps/api/core";

interface Props {
  petPath: string;
}

export default function PetImage({ petPath }: Props) {
  const src =
    petPath === "bundled" || petPath === ""
      ? "/assets/pets/default_pet.png"
      : petPath.startsWith("http") || petPath.startsWith("data:")
      ? petPath
      : convertFileSrc(petPath);

  return (
    <img
      src={src}
      alt="Tutor Pet"
      className="w-20 h-20 object-contain animate-bounce-soft drop-shadow-md select-none"
      draggable={false}
    />
  );
}
