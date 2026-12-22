import { describe, expect, it } from "vitest";
import { libraryZone, rideId, tabOf } from "./routes";

describe("indirizzi dell'app unica", () => {
  it("le tre pagine della barra", () => {
    expect(tabOf("/")).toBe("oggi");
    expect(tabOf("/allenamenti")).toBe("allenamenti");
    expect(tabOf("/libreria")).toBe("allenamenti");
    // «Pedala» senza seduta (widget, collegamenti di MasCoach) porta alle sedute da fare.
    expect(tabOf("/rulli")).toBe("allenamenti");
    expect(tabOf("/forma")).toBe("forma");
  });
  it("le pagine del menu non accendono la barra", () => {
    for (const p of ["/calendario", "/stagione", "/coach", "/attivita", "/analisi", "/analisi/recupero", "/test", "/impostazioni", "/libreria/vo2"]) expect(tabOf(p)).toBeNull();
  });
  it("il player si apre dai collegamenti di MasCoach e da quelli della libreria", () => {
    expect(rideId("/rulli/172386556")).toBe("172386556");
    expect(rideId("/pedala/lib-12")).toBe("lib-12");
    expect(rideId("/rulli/prova")).toBe("prova");
    expect(rideId("/rulli")).toBeNull();
    expect(rideId("/attivita/i1")).toBeNull();
  });
  it("la zona della libreria", () => {
    expect(libraryZone("/libreria/vo2")).toBe("vo2");
    expect(libraryZone("/libreria")).toBeNull();
  });
});
