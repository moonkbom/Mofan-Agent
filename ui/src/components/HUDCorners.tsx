export default function HUDCorners() {
  const cornerStyle =
    "absolute w-8 h-8 border-[#00F0FF]/30 pointer-events-none";
  return (
    <>
      <div className={`${cornerStyle} top-3 left-3 border-t-2 border-l-2`} />
      <div className={`${cornerStyle} top-3 right-3 border-t-2 border-r-2`} />
      <div className={`${cornerStyle} bottom-3 left-3 border-b-2 border-l-2`} />
      <div className={`${cornerStyle} bottom-3 right-3 border-b-2 border-r-2`} />
    </>
  );
}