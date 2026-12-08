export type QuotaSnapshot = {
  assigned: number;
  issued: number;
  reserved: number;
  returned: number;
};

export function availableQuota(snapshot: QuotaSnapshot): number {
  return snapshot.assigned - snapshot.issued - snapshot.reserved + snapshot.returned;
}

export function assertQuotaCanBeReduced(snapshot: QuotaSnapshot, nextAssigned: number) {
  if (!Number.isSafeInteger(nextAssigned) || nextAssigned < 0) {
    throw new Error("El cupo debe ser un entero no negativo.");
  }
  const committed = snapshot.issued + snapshot.reserved - snapshot.returned;
  if (nextAssigned < committed) {
    throw new Error(`El cupo mínimo permitido es ${committed}; ya hay tarjetas emitidas o reservadas.`);
  }
}

export function assertCanIssue(snapshot: QuotaSnapshot, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 500) {
    throw new Error("El lote debe contener entre 1 y 500 tarjetas.");
  }
  const available = availableQuota(snapshot);
  if (quantity > available) {
    throw new Error(
      available <= 0
        ? "No quedan tarjetas disponibles. Solicita más cupo al administrador."
        : `Cupo insuficiente: quedan ${available} tarjetas disponibles.`
    );
  }
}
