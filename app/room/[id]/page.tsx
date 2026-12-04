import JoinForm from "../../JoinForm";
import Meeting from "./Meeting";

// Every room is per-request (name/role from the URL), nothing to prerender.
export const instant = false;

export default async function RoomPage({ params, searchParams }: PageProps<"/room/[id]">) {
  const { id } = await params;
  const { name, role } = await searchParams;

  // Opened from a shared link: ask for name and role first.
  if (typeof name !== "string" || typeof role !== "string") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-stone-100 p-6 text-stone-900">
        <h1 className="text-3xl font-bold">Join meeting {id}</h1>
        <JoinForm room={id} />
      </main>
    );
  }

  return <Meeting room={id} name={name} role={role} />;
}
