/** The website start's one question (CR-151): the product page's address. */
import { Button, Field, Input } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState, type SyntheticEvent } from "react";
import { isProductAddress } from "../../offers/components/draft.ts";
import { sw } from "./messages.ts";

/** "example.com" is what people type; the API takes "https://example.com". */
export function addressOf(text: string): string {
  const trimmed = text.trim();
  return trimmed === "" || trimmed.includes("://") ? trimmed : `https://${trimmed}`;
}

export interface AddressFormProps {
  reading: boolean;
  /** Whether a page was read already. */
  again: boolean;
  onRead: (address: string) => void;
}

export function AddressForm({ reading, again, onRead }: AddressFormProps) {
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const address = addressOf(text);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setTried(true);
    if (isProductAddress(address) && !reading) onRead(address);
  };
  return (
    <form className="ce-start__panel" onSubmit={submit} noValidate>
      <Field
        label={sw("address")}
        hint={sw("addressHint")}
        error={tried && !isProductAddress(address) ? sw("addressError") : undefined}
      >
        <Input
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </Field>
      <div className="ce-start__actions">
        <Button
          type="submit"
          variant={again ? "secondary" : "primary"}
          busy={reading}
          disabled={reading}
        >
          {sw(reading ? "reading" : again ? "readAgain" : "read")}
        </Button>
        {again ? null : (
          <Button asChild variant="quiet">
            <Link to="/offers/new">{sw("byHand")}</Link>
          </Button>
        )}
      </div>
    </form>
  );
}
