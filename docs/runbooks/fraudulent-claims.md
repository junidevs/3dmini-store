# Runbook: fraudulent claim wave

Signals: many "transit_damage" claims in a short time, photos without EXIF, the same images in
several claims, risk score >= 50, new accounts or one shipping address.

1. Admin -> Zwroty i reklamacje: look at the risk score first. A person always decides; there
   is no automatic approval.
2. Compare with the pack-out evidence on the order (Wysyłka -> zdjęcia z pakowania, weight).
3. The one-time code written next to the item must match the code of that day for that line.
4. Transit damage: open a carrier claim with the pack-out photos; prefer sending the broken part
   over a refund.
5. Repeated abuse: reject with a factual resolution, keep the evidence, add a ticket note for the
   e-mail/address, block COD for it. Chargebacks appear in Zadania ("Spór płatności") with the
   evidence deadline.
