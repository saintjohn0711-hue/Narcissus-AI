import { redirect } from "next/navigation";

/** Studio is one workspace; its modes live inside it. */
export default function StudioXMenuPage() {
  redirect("/studio");
}
