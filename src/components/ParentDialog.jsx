import { useEffect, useRef } from "react";

export default function ParentDialog({ title, onClose, children }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={dialogRef} className="parent-dialog" aria-labelledby="parent-dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2 id="parent-dialog-title" className="text-xl font-bold">{title}</h2>
        <button type="button" className="small-button" onClick={onClose} autoFocus>Done</button>
      </div>
      {children}
    </dialog>
  );
}
