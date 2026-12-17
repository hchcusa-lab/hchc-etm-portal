type DeliveryStatus = "pending" | "sent" | "failed" | "delivered" | "bounced" | "suppressed";

export function canReuseIntakeInvitation(input: {
  consumedAt?: Date | null;
  deliveryStatus?: DeliveryStatus;
  deliveryCreatedAt?: Date;
  now?: Date;
}): boolean {
  if (input.consumedAt) return false;
  if (input.deliveryStatus === "sent" || input.deliveryStatus === "delivered") return true;
  if (input.deliveryStatus !== "pending" || !input.deliveryCreatedAt) return false;

  const now = input.now ?? new Date();
  return input.deliveryCreatedAt.getTime() > now.getTime() - 5 * 60_000;
}