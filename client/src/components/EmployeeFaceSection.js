import { useState } from "react";
import { ScanFace, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "./common/Button";
import ConfirmDialog from "./common/ConfirmDialog";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "./common/Dialog";
import * as utils from "../utils/utils";
import { deleteEmployeeFace, fetchEmployeeFace } from "../apis/api.employees";
import { queryEmployeeFaceKey } from "../apis/queryKeys";

// Rostro para fichar (en la solapa Asistencia). El empleado lo registra en la
// tablet con su DNI; acá se ve si lo tiene y se puede eliminar (por ejemplo si
// se registró la cara equivocada). La foto del registro queda en Documentos.
export default function EmployeeFaceSection({ employeeId }) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [photoOpen, setPhotoOpen] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: queryEmployeeFaceKey(employeeId),
    queryFn: () => fetchEmployeeFace(employeeId),
  });
  const face = data?.face;

  const deleteMut = useMutation({
    mutationFn: () => deleteEmployeeFace(employeeId),
    onSuccess: () => {
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: queryEmployeeFaceKey(employeeId) });
    },
    onError: (e) => setDeleteError(e.message),
  });

  return (
    <div className="flex flex-wrap items-center gap-2 border border-slate-200 rounded-lg bg-white p-3">
      <ScanFace className="w-4 h-4 text-slate-400" />
      <span className="text-sm font-semibold text-slate-700">Rostro para fichar</span>
      {isLoading ? (
        <span className="text-sm text-slate-400">Cargando…</span>
      ) : isError ? (
        <span className="text-sm text-red-600">No se pudo cargar</span>
      ) : face ? (
        <>
          {face.photo_url && (
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              title="Ver la foto del registro"
              className="shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <img
                src={face.photo_url}
                alt="Foto del registro facial"
                className="size-12 rounded-lg object-cover ring-1 ring-slate-200 hover:ring-slate-400"
              />
            </button>
          )}
          <span className="text-sm text-slate-700">
            Registrado el {utils.formatDate(face.created_at)}
            <span className="text-xs text-slate-400">
              {" "}
              · {face.samples} capturas · la foto está en Documentos
            </span>
          </span>
          <Button
            variant="outlined"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            Eliminar rostro
          </Button>
        </>
      ) : (
        <span className="text-sm text-slate-500">
          Sin registrar: el empleado lo registra en la tablet con su DNI.
        </span>
      )}

      <Dialog open={photoOpen} onOpenChange={setPhotoOpen}>
        <DialogContent className="p-4 max-w-[90vw] flex flex-col gap-3">
          <div className="flex items-center gap-4">
            <DialogTitle className="text-sm font-semibold text-slate-700">
              Foto del registro facial
              {face && (
                <span className="font-normal text-slate-400">
                  {" "}
                  · {utils.formatDate(face.created_at)}
                </span>
              )}
            </DialogTitle>
            <DialogClose
              aria-label="Cerrar"
              className="ml-auto p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </DialogClose>
          </div>
          {face?.photo_url && (
            <img
              src={face.photo_url}
              alt="Foto del registro facial"
              className="max-h-[75vh] max-w-full rounded object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => !open && !deleteMut.isPending && setConfirmOpen(false)}
        title="¿Eliminar el rostro registrado?"
        description="El empleado no va a poder fichar con la cara hasta que vuelva a registrarse en la tablet. Los fichajes y la foto en Documentos no se borran."
        confirmLabel="Eliminar"
        variant="destructive"
        isLoading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
      >
        {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
      </ConfirmDialog>
    </div>
  );
}
