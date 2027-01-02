import type { FormCard as Card } from "@axe-os/api-types";
import { cardState, closesIn, specOf, targetOf, type OpenedForm } from "@axe-os/client-core/sealing";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { parseUrl, sealing } from "../forms";
import { useNow, useSession, useView } from "../hooks";
import { session } from "../session";
import { Action } from "./parts";
import { T } from "./text";

export function FormCard({ card, readOnly }: { card: Card; readOnly: boolean }) {
  const { server } = useSession();
  const [opened, setOpened] = useState<OpenedForm | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    async function verify() {
      try {
        const head = specOf(card.link, parseUrl);
        const form = await sealing(server?.url ?? "").openFormLink(card.link, card.id || head.form, Math.min(Date.now(), Date.parse(head.expires) - 1));
        if (form.spec.fields.some((f) => f.type === "choice" && (!Array.isArray(f.choices) || f.choices.some((c) => typeof c !== "string")))) throw new Error();
        if (live) setOpened(form);
      } catch {
        if (live) setBad("The link, signature or node key is invalid.");
      }
    }
    void verify();
    return () => {
      live = false;
    };
  }, [card.id, card.link, server]);
  const detail = useView(opened ? { kind: "form.detail", formId: opened.spec.form } : null);
  const now = useNow(opened ? 1000 : null);
  const state = cardState({ opened, bad, server: detail?.form, card: card.state, done: false, sending: false, now });
  if (bad)
    return (
      <T color="statusDanger" accessibilityRole="alert">
        Cannot verify sealed form. {bad}
      </T>
    );
  if (!opened) return <T>Checking the form’s signature…</T>;
  const { fields, purpose } = opened.spec;
  const target = targetOf(opened.spec);
  return (
    <View style={{ gap: 8 }}>
      <T size="sub" color="textSecondary" weight="600">
        Sealed form
      </T>
      <T size="head" weight="600">
        {purpose || "Private reply"}
      </T>
      <T size="sub" color="textSecondary">
        {[target && "For " + target, fields.length + " field" + (fields.length === 1 ? "" : "s"), state === "open" && closesIn(opened.expires - now)].filter(Boolean).join(" · ")}
      </T>
      {readOnly &&
        fields.map((f) => (
          <T key={f.name}>
            {f.label || f.name} · {f.type}
          </T>
        ))}
      {state === "open" ? (
        readOnly ? (
          <T>Read-only chat</T>
        ) : (
          <Action
            label="Fill form"
            onPress={() => {
              if (session.forms.open(session, card.link, opened)) router.push("/sealed-form");
            }}
          />
        )
      ) : (
        <T weight="600">{state === "delivered" ? "✓ Delivered" : state === "expired" ? "Expired" : "Sent · held until the node reconnects"}</T>
      )}
    </View>
  );
}
