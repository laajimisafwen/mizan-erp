"use client";

export function PrintButton() {
  return (
    <div className="no-print mb-4 flex justify-end gap-2">
      <button className="btn-secondary" onClick={() => window.history.back()}>
        Retour
      </button>
      <button className="btn-primary" onClick={() => window.print()}>
        Imprimer / Enregistrer en PDF
      </button>
    </div>
  );
}
