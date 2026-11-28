# Przewodnik po panelu administracyjnym

Panel działa pod adresem `admin.<domena>` (lokalnie: http://localhost:3001). W produkcji dostęp
chroni Cloudflare Access - logujesz się adresem e-mail z listy pracowników.

Na razie pracujemy lokalnie na danych testowych: panel działa bez logowania jako konto
`seed@admin` (rola właściciela, widoczne na dole menu bocznego). Ikona obok nazwy panelu
przełącza motyw: systemowy -> jasny -> ciemny.

Każda zmiana zapisana w panelu trafia do **Dziennika audytu** (kto, co, kiedy, różnica).

## Pulpit

Zamówienia dziś, opłacone i sprzedaż z ostatnich 7 dni, liczba otwartych zadań oraz lista „Do
zrobienia” (pozycje do produkcji, gotowe do wysyłki, zgłoszenia, zwroty, reklamacje, klienci
czekający na produkt). Pod nimi **Trendujące produkty** (top 5 z 7 dni) i **Żywica do
zamówienia** (stan poniżej progu, z linkiem do sklepu dostawcy). Niżej katalog, niski stan i lista
startowa (ile treści demonstracyjnych zostało). Sklep produkcyjny nie opublikuje treści oznaczonych jako demo.

## Trendy

Ranking produktów z ostatnich 7 lub 30 dni względem poprzedniego okresu: wyświetlenia strony
produktu (anonimowy licznik bez cookies, boty pomijane), sprzedane sztuki, sprzedaż PLN, dodania
do listy życzeń i zapisy na powiadomienia. „nowość” = brak ruchu w poprzednim okresie. Źródła
ruchu i kampanie są w Google Analytics / Tag Managerze (po zgodzie klienta).

## Zadania

Sprawy, które wymagają decyzji człowieka. Powstają same: niezgodność w raporcie wypłat, spór
płatności (chargeback - z terminem na dowody), brak rejestracji EPR dla kraju wysyłki, kończąca
się żywica, korekta faktury do wystawienia w Fakturowni. Po załatwieniu kliknij „Załatwione”.

## Sprzedaż

### Zamówienia

Lista z wyszukiwaniem po numerze lub e-mailu i filtrem statusu. Po kliknięciu numeru:

- **Pozycje** - każda pozycja ma własny status. Lista „Zmień status” pokazuje tylko dozwolone
  przejścia (np. Opłacone -> W druku -> Kontrola jakości -> Pakowanie -> Gotowe do wysyłki).
  Historia zmian jest pod każdą pozycją.
- **Wysyłka** - zaznacz użyte opakowania z katalogu i ilości, wpisz wagę paczki, „Spakuj i
  utwórz etykietę” (lokalnie symulator Furgonetki). Waga materiałów trafia do raportu BDO/EPR,
  a paczka jest ubezpieczona na wartość zamówienia. Dodaj zdjęcia z pakowania (do 6, aparat
  telefonu) - to dowód przy reklamacjach. Potem „Nadaj” i „Doręczono”. Klient dostaje e-mail
  przy nadaniu i doręczeniu.
- **Płatności i zwroty** - historia płatności; „Zwróć środki” (tylko właściciel) z kwotą
  i powodem. Nie można zwrócić więcej niż zapłacono.
- **Anuluj zamówienie** - zwalnia rezerwacje; opłacone kwoty trzeba zwrócić osobno.

### Produkcja

- **Pozycje zamówień** - tablica: Do druku, W druku, QC i malowanie, Pakowanie. Najstarsze
  zamówienia na górze; czerwony termin = mniej niż 2 dni do końca okna dostawy.
- **Kolejka druku** - zaznacz pozycje na jedną płytę, wybierz drukarkę, żywicę i zużycie (ml),
  „Utwórz zlecenie”. Potem: Start druku -> Umyte -> Utwardzone -> Kontrola OK. Start przenosi
  opłacone pozycje do „W druku”. Nieudany wydruk wymaga przyczyny i wraca do kolejki. Żywica
  ubywa automatycznie; gdy spadnie poniżej progu, powstaje zadanie.
- **Lista kompletacji** - wszystko w pakowaniu, zsumowane po SKU, do wydruku.
- **Drukarki i żywice** - katalog sprzętu i materiałów (cena za litr, stan, próg alarmu,
  dostawca i link do zamówienia; przy drukarce link do instrukcji / części). Link „Zamów żywicę”
  pojawia się też w zadaniu „Mało żywicy” i na pulpicie. Opakowania mają taki sam link.

Przy zamówieniu: **List pakowy** (bez cen, z numerami egzemplarzy) do włożenia do paczki.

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
zgłoszeniu widać historię zamówień klienta. Nad polem odpowiedzi są **gotowe odpowiedzi** -
kliknięcie wstawia szablon, który możesz poprawić (zarządzanie: Zgłoszenia -> Gotowe odpowiedzi).
Odpowiedź wysyłana jest e-mailem; po wysłaniu wybierz status (Czeka na klienta / Otwarte /
Zamknięte). Klient najpierw przechodzi przez kreator pomocy na stronie zamówienia (śledzenie,
anulowanie, zwrot, reklamacja, faktura), więc zgłoszeń jest mniej.

### Klienci

Kupujący zgrupowani po e-mailu (goście i konta), liczba i wartość zamówień, zgoda
marketingowa. Kliknięcie e-maila pokazuje zamówienia tej osoby.

### Powiadomienia

Klienci zapisani na powrót produktu lub na listę oczekujących dropu. E-maile wychodzą
automatycznie co 5 minut, gdy produkt jest dostępny. Przy dropie możesz kliknąć „Wyślij teraz”
w chwili startu sprzedaży.

### Kupony

Dodawanie i edycja kodów rabatowych (tylko właściciel): procent (1-90) lub kwota w PLN,
minimalna wartość koszyka, okres ważności (czas warszawski), limit użyć, aktywność.
Rabat zawsze liczy serwer.

## Katalog

- **Nowy produkt** - jeden formularz: treści, drukarka i żywica wybierane z listy (katalog
  Produkcja -> Drukarki i żywice), pierwszy wariant z ceną PLN i stanem początkowym, zdjęcie
  główne, galeria (kilka plików naraz) i model 3D (.glb). Jeśli coś się nie zapisze, strona
  produktu pokaże co poprawić.
- **Produkty** - pełna edycja: treści PL/EN, warianty (skala, wykończenie, SKU), ceny,
  stany, media (zdjęcia, model 3D GLB z podglądem), harmonogram publikacji. Drop to produkt
  „limitowany” z datą publikacji w przyszłości: sklep pokazuje odliczanie i listę oczekujących
  do 30 dni wcześniej.
- **Import / eksport CSV** (Produkty -> Import / eksport CSV) - pobierz katalog, popraw w
  arkuszu, wyślij plik w trybie „Tylko sprawdź” (raport błędów per wiersz), potem „Zapisz
  zmiany”. Ceny zapisują historię (Omnibus), zmiany stanu - ruch magazynowy „korekta”.
- **Kategorie i motywy** - nazwy, kolejność i motyw kolorystyczny z kontrolą kontrastu.
- **Strony** - kreator stron z bloków (strona główna, kategorie, FAQ, strony prawne).
- **Magazyn** - stany wszystkich wariantów, zmiany z kodem przyczyny, filtr niskiego stanu.
- **Opakowania i EPR** - katalog opakowań (materiał, waga, dostawca, nr deklaracji zgodności)
  i rejestracje EPR per kraj (BDO w Polsce, LUCID w Niemczech). Czerwony pasek = wysyłki do
  kraju bez ważnej rejestracji.
- **Harmonogram** - co zmieni się samo: publikacje i dropy, okna kategorii i kuponów, zadania w
  tle z czasem ostatniego uruchomienia.

## Finanse

- **Koszty i marże** (tylko właściciel) - kalkulacja kosztu jednostkowego wariantu: żywica,
  czas druku, odrzuty, malowanie, opakowanie, inne. Marża liczona od ceny netto. Wartości
  poniżej 30% są oznaczone na czerwono.
- **Raporty i VAT** (tylko właściciel) - raport miesięczny wg daty opłacenia: sprzedaż,
  VAT wg stawki, sprzedaż wg kraju, zwroty, opakowania (BDO/EPR). Przyciski pobierają pliki
  CSV dla księgowej. Paczka jest też wysyłana automatycznie 1. dnia miesiąca na adres z
  ustawienia `finance.accountant_email`.

- **Uzgadnianie** (tylko właściciel) - import raportu wypłaty (Stripe lub pobrania od
  przewoźnika; kolumny `order_number,type,gross,fee`). Każdy wiersz jest porównany z
  zamówieniem, różnice trafiają do Zadań.
- **Koszty usług** (tylko właściciel) - miesięczne koszty serwera, Cloudflare, poczty itd.
  względem limitu z ustawienia `finance.monthly_budget_cap` (alarm 50/80/100%) oraz wewnętrzna
  wycena magazynu (ilość × koszt jednostkowy). Raport kosztów co poniedziałek e-mailem.
- Do każdego zwrotu środków worker wystawia **korektę faktury** (lokalnie numeracja KOR/...;
  z Fakturownią - zadanie do wystawienia korekty w Fakturowni).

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
4. Automatyczny test całego procesu: `node scripts/e2e-flow.mjs` (67 kroków: zakup, produkcja,
   wysyłka, odstąpienie, zwrot, konto, lista życzeń, adresy, RODO, druk, uzgadnianie, CSV).
5. Test w przeglądarce z kontrolą dostępności: `pnpm test:e2e --project=chromium`.

## Konto klienta (co widzi kupujący)

Logowanie linkiem z e-maila albo kluczem dostępu (odcisk palca / Face ID). W koncie: zamówienia,
lista życzeń, adresy i dane do faktury, klucze dostępu, zalogowane urządzenia, zgoda
marketingowa, pobranie danych (RODO) i usunięcie konta. Przy logowaniu z nowego urządzenia
klient dostaje e-mail z ostrzeżeniem.

## Telefon

Panel działa na telefonie: menu otwiera przycisk ☰ w prawym górnym rogu, zamyka X, kliknięcie
obok menu albo przejście na inną stronę. Tabele przewijają się w poziomie.

## Powiadomienia

Każdy zapis w panelu kończy się dymkiem w prawym dolnym rogu: zielony = zapisano, czerwony =
nie zapisano (z powodem, np. „SKU jest już zajęte”). Jeśli formularz ma błędne pola, ich lista
jest pod formularzem. Wgrywanie pliku pokazuje „Wysyłanie…”, a potem wynik.

Gdy strona panelu nie może pobrać danych (np. kontener api się restartuje), zobaczysz ekran
„Nie udało się wczytać strony” z przyciskiem „Spróbuj ponownie”. Jeśli błąd wraca, sprawdź
`docker compose logs api`.

Klienci sklepu widzą takie same dymki po polsku lub angielsku (dodanie do koszyka, kod rabatowy,
błędy płatności), bez technicznych komunikatów.

## Modele 3D

Wgrywaj pliki `.glb` (glTF 2.0) do 25 MB, także prosto z Meshy. Nie musisz ich odchudzać:
po wgraniu sklep sam robi dwie wersje, zwykle w kilka sekund:

- **komputer**: do 300 tys. trójkątów, tekstury 2K;
- **telefon**: do 60 tys. trójkątów, tekstury 1K.

W tym czasie przy pliku widać „optymalizacja...”, a strona sama się odświeża. Potem pojawia się
raport, np. „Oryginał 1,43 mln trójkątów → komputer 300 tys., telefon 60 tys.”. Klienci widzą
model dopiero po optymalizacji. Oryginał zostaje w prywatnym magazynie i nigdy nie jest
publiczny.

Jeśli plik zostanie **odrzucony**, przy pliku jest powód, np. „plik nie zawiera siatki
trójkątów” (sama chmura punktów) albo „model ma ponad 8 mln trójkątów”. Popraw plik i wgraj go
ponownie.

## Kopie zapasowe

Robią się same, nic nie musisz klikać:

- **Baza danych** (zamówienia, klienci, produkty) jest kopiowana na bieżąco: w razie awarii
  tracimy najwyżej ostatnie 5 minut. Co noc o 2:30 powstaje też pełna kopia i osobny zrzut bazy
  u drugiego dostawcy (Backblaze).
- **Zdjęcia i modele 3D** są w Cloudflare R2 i co noc kopiują się do Backblaze.
- Kopie są zaszyfrowane. Klucze do odszyfrowania są tylko w Twoim menedżerze haseł i w
  GitHubie, nigdy na serwerze. Przez 30 dni nikt nie może ich usunąć, nawet z dostępem do
  serwera.
- **Co tydzień** (poniedziałek rano) GitHub sam odtwarza najnowszą kopię na próbnym serwerze i
  sprawdza dane.

Jeśli kopia się nie uda albo test odtworzenia nie przejdzie, dostaniesz powiadomienie z Better
Stack (e-mail i aplikacja). Co wtedy zrobić: `docs/runbooks/backups.md`.

## Strona produktu i atmosfera

Każda kategoria ma **atmosferę** (Kategorie i motywy → „Atmosfera stron produktów”):
światło sceny 3D, efekt tła (żar, pył, mgła albo czyste studio) i żarzącą się etykietę
kategorii. W produkcie, w karcie „Atmosfera strony produktu”, możesz wybrać inny preset,
wpisać własny kolor (#RRGGBB) i ustawić jego siłę. Bez wpisu kolor liczymy automatycznie ze
zdjęcia głównego w chwili wgrania. Starsze zdjęcia nie mają koloru, więc wgraj je ponownie,
jeśli chcesz efekt.

Pole **„Seria / kolekcja”** (w treści PL i EN) pokazuje się pod nazwą produktu.

Na komputerach scena 3D ładuje się sama, a efekty tła się ruszają. Na telefonach klient stuka
„Obróć w 3D”, a tło jest spokojne (oszczędza baterię). Klient może zmienić światło, przełączyć
model na „Surowa żywica” albo „Siatka”, włączyć obracanie i tryb skupienia.

## Opinie

Opinię może dodać tylko zalogowany klient, którego zamówienie z tym produktem zostało wysłane
(Konto → „Opinie o zakupach”). Każda opinia czeka w panelu **Opinie → Do sprawdzenia**:

- **Opublikuj** - opinia trafia na stronę produktu; możesz dodać publiczną odpowiedź sklepu.
- **Nie publikuj** - podaj powód (widzisz go tylko Ty).

Nie odrzucaj opinii tylko dlatego, że jest negatywna (prawo UE). Odrzucaj treści niezgodne z
regulaminem: dane osobowe, wulgaryzmy, spam. Gwiazdki przy nazwie produktu pojawiają się po
pierwszej opublikowanej opinii. Edytowana opinia wraca do sprawdzenia.
