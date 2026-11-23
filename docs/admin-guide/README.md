# Przewodnik po panelu administracyjnym

Panel działa pod adresem `admin.<domena>` (lokalnie: http://localhost:3001). W produkcji dostęp
chroni Cloudflare Access - logujesz się adresem e-mail z listy pracowników.

Na razie pracujemy lokalnie na danych testowych: panel działa bez logowania jako konto
`seed@admin` (rola właściciela, widoczne na dole menu bocznego). Ikona obok nazwy panelu
przełącza motyw: systemowy -> jasny -> ciemny.

Każda zmiana zapisana w panelu trafia do **Dziennika audytu** (kto, co, kiedy, różnica).

## Pulpit

Liczby katalogu i magazynu oraz lista startowa: ile treści demonstracyjnych (placeholderów)
jest jeszcze w sklepie. Sklep produkcyjny nie opublikuje treści oznaczonych jako demo.

## Sprzedaż

### Zamówienia

Lista z wyszukiwaniem po numerze lub e-mailu i filtrem statusu. Po kliknięciu numeru:

- **Pozycje** - każda pozycja ma własny status. Lista „Zmień status” pokazuje tylko dozwolone
  przejścia (np. Opłacone -> W druku -> Kontrola jakości -> Pakowanie -> Gotowe do wysyłki).
  Historia zmian jest pod każdą pozycją.
- **Wysyłka** - „Utwórz etykietę” (lokalnie symulator Furgonetki). Podaj wagę i materiały
  opakowania w formacie `paper:120, plastic:8` - z tego powstaje raport BDO/EPR. Potem
  „Nadaj” i „Doręczono”. Klient dostaje e-mail przy nadaniu i doręczeniu.
- **Płatności i zwroty** - historia płatności; „Zwróć środki” (tylko właściciel) z kwotą
  i powodem. Nie można zwrócić więcej niż zapłacono.
- **Anuluj zamówienie** - zwalnia rezerwacje; opłacone kwoty trzeba zwrócić osobno.

### Produkcja

Tablica pozycji w realizacji: Do druku, W druku, QC i malowanie, Pakowanie. Najstarsze
zamówienia są na górze. Przyciski przesuwają pozycję do następnego etapu. Czerwony termin
oznacza, że do końca okna dostawy zostały mniej niż 2 dni.

### Zwroty i reklamacje

- **Odstąpienia od umowy** - klient składa je sam na stronie zamówienia („Odstąp od umowy
  tutaj” -> „Potwierdź odstąpienie”). Gdy paczka wróci, kliknij „Towar dotarł - przyjmij na
  stan”, a potem zleć zwrot środków w zamówieniu. Termin zwrotu pieniędzy (14 dni od
  oświadczenia) jest podany przy każdej sprawie.
- **Reklamacje** - opis, zdjęcia (z kodem weryfikacyjnym napisanym przez klienta na kartce)
  i ocena ryzyka. Decyzję zawsze podejmuje człowiek: „Uznaj” lub „Odrzuć” z opisem
  rozwiązania, który trafi do klienta e-mailem.

### Zgłoszenia

Wiadomości z formularza kontaktowego, posortowane wg terminu SLA (1 dzień roboczy). W
zgłoszeniu widać historię zamówień klienta. Odpowiedź wysyłana jest e-mailem; po wysłaniu
wybierz status (Czeka na klienta / Otwarte / Zamknięte).

### Klienci

Kupujący zgrupowani po e-mailu (goście i konta), liczba i wartość zamówień, zgoda
marketingowa. Kliknięcie e-maila pokazuje zamówienia tej osoby.

### Kupony

Dodawanie i edycja kodów rabatowych (tylko właściciel): procent (1-90) lub kwota w PLN,
minimalna wartość koszyka, okres ważności (czas warszawski), limit użyć, aktywność.
Rabat zawsze liczy serwer.

## Katalog

- **Produkty** - pełna edycja: treści PL/EN, warianty (skala, wykończenie, SKU), ceny,
  stany, media (zdjęcia, model 3D GLB z podglądem), harmonogram publikacji.
- **Kategorie i motywy** - nazwy, kolejność i motyw kolorystyczny z kontrolą kontrastu.
- **Strony** - kreator stron z bloków (strona główna, kategorie, FAQ, strony prawne).
- **Magazyn** - stany wszystkich wariantów, zmiany z kodem przyczyny, filtr niskiego stanu.

## Finanse

- **Koszty i marże** (tylko właściciel) - kalkulacja kosztu jednostkowego wariantu: żywica,
  czas druku, odrzuty, malowanie, opakowanie, inne. Marża liczona od ceny netto. Wartości
  poniżej 30% są oznaczone na czerwono.
- **Raporty i VAT** (tylko właściciel) - raport miesięczny wg daty opłacenia: sprzedaż,
  VAT wg stawki, sprzedaż wg kraju, zwroty, opakowania (BDO/EPR). Przyciski pobierają pliki
  CSV dla księgowej. Paczka jest też wysyłana automatycznie 1. dnia miesiąca na adres z
  ustawienia `finance.accountant_email`.

## Platforma

- **Ustawienia** - wartości zmieniające działanie sklepu bez programisty (czas rezerwacji
  koszyka, limity dropów, pobranie, darmowa dostawa, godzina odcięcia, czasy realizacji,
  tryb VAT, próg niskiego stanu, e-mail księgowej).
- **Flagi** - wyłączniki awaryjne (zamówienia, pobranie, przeglądarka 3D, tryb serwisowy).
- **Rynki** - kraje i waluty; na start tylko Polska (PLN).
- **Dziennik audytu** - historia wszystkich zmian.
- **Lista startowa** - co trzeba uzupełnić przed startem (dane firmy `[XXXXX]`, teksty
  prawne, usunięcie placeholderów).

## Test lokalny całego procesu

1. Sklep: http://localhost:3000 - dodaj produkt do koszyka, przejdź do kasy, zapłać w
   symulatorze płatności.
2. Panel: zamówienie pojawi się w **Zamówieniach** i **Produkcji**.
3. E-maile do klientów: Mailpit http://localhost:58025.
4. Automatyczny test całego procesu: `node scripts/e2e-flow.mjs`.
