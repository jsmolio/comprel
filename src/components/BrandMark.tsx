import Image from "next/image";
import mark from "@/app/icon.svg";

export function BrandMark({ size = 36 }: { size?: number }) {
  return <Image src={mark} width={size} height={size} alt="" unoptimized />;
}
