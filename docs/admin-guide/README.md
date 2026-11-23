# Przewodnik po panelu administracyjnym

Panel działa pod adresem `admin.<domena>` (lokalnie: http://localhost:3001). Dostęp chroni
Cloudflare Access - logujesz się adresem e-mail z listy pracowników. Na etapie Fazy 2 panel
**tylko wyświetla dane**; dodawanie i edycja pojawią się w kolejnych etapach (S1, S10).

Na razie pracujemy lokalnie na danych testowych: panel działa bez logowania jako konto
`seed@admin` (widoczne na dole menu bocznego). Ikona obok nazwy panelu przełącza motyw:
systemowy -> jasny -> ciemny (wybór jest zapamiętany w przeglądarce).

## Pulpit

- **Produkty, Kategorie** - liczba pozycji w katalogu.
- **Sztuki na stanie / Zarezerwowane** - suma stanów magazynowych wszystkich wariantów.
  Rezerwacje pojawią się, gdy powstanie koszyk (etap S4).
- **Lista startowa: placeholdery** - ile treści demonstracyjnych jest jeszcze w sklepie
  (produkty, kategorie, opublikowane strony). Sklep produkcyjny nie opublikuje treści
  oznaczonych jako demo. Gdy wszystkie liczby spadną do zera, pojawi się „Gotowe do startu”.

## Produkty

Tabela wszystkich produktów: nazwa (z oznaczeniem **demo**), typ (pojedyncza figurka, zestaw,
pakiet, podstawka, część zamienna, edycja limitowana), dostępność (na stanie, na zamówienie,
przedsprzedaż), liczba wariantów (skala i wykończenie), stan / rezerwacje oraz najniższa cena
w PLN.

## Ustawienia platformy

- **Rejestr ustawień** - wartości, które zmieniają działanie sklepu bez programisty, np. czas
  rezerwacji koszyka, limity sztuk na klienta w dropie, opłata i limit za pobraniem, progi
  darmowej dostawy, godzina odcięcia wysyłek, czasy realizacji, tryb VAT (`vat_active` -
  ceny z VAT; `exempt` - zwolnienie z art. 113). Kolumna „Właściciel” mówi, która rola może
  zmienić daną wartość. Wartości oznaczone „publiczne” widzi sklep.
- **Flagi i wyłączniki** - awaryjne wyłączniki (np. checkout, płatność za pobraniem, przeglądarka
  3D, tryb serwisowy).
- **Rynki** - kraje i waluty. Na start włączona jest tylko Polska (PLN). Kolejny kraj można
  włączyć dopiero po wpisaniu jego rejestracji opakowaniowej (EPR).

Każda zmiana ustawień będzie zapisywana w dzienniku audytu z historią wersji (etap S10).
