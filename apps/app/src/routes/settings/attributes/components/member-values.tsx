/**
 * About you, and for an Owner or Admin anyone on the team (CR-129, CR-127's
 * open item): everyone sets their own member attributes; a person who may
 * define attributes (`settings.update`) also picks a member from the
 * workspace's members and sets theirs, as the API allows them
 * (`/v1/attributes/values/member/{userId}`). With no member attributes yet,
 * that person is offered to add one here, not told who may (CR-130).
 */
import {
  Button,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ce/ui";
import { useState } from "react";
import { AttributeValues } from "../../../../components/attributes/attribute-values.tsx";
import { ME } from "../../../../components/attributes/queries.ts";
import { aaw } from "./messages.ts";
import { useTeamMembers, type TeamMember } from "../../../../lib/team-members.ts";

function MemberPicker(props: {
  team: readonly TeamMember[];
  chosen: string;
  onChoose: (id: string) => void;
}) {
  return (
    <Field
      className="ce-attributes-settings__who"
      label={aaw("attributes.who.label")}
      hint={aaw("attributes.who.hint")}
    >
      {(wiring) => (
        <Select value={props.chosen} onValueChange={props.onChoose}>
          <SelectTrigger {...wiring}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ME}>{aaw("attributes.who.you")}</SelectItem>
            {props.team.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export interface MemberValuesProps {
  admin: boolean;
  /** Opens a new member attribute (CR-130): what an admin sees when none exist yet. */
  onAdd: () => void;
}

export function MemberValues({ admin, onAdd }: MemberValuesProps) {
  const members = useTeamMembers(admin);
  const [chosen, setChosen] = useState(ME);
  const team = members.data ?? [];
  const member = chosen === ME ? undefined : team.find((each) => each.id === chosen);
  return (
    <section className="ce-app-settings ce-attributes-settings__you">
      {admin && team.length > 0 ? (
        <MemberPicker team={team} chosen={chosen} onChoose={setChosen} />
      ) : null}
      {admin && members.isError ? <p className="ui-small">{aaw("attributes.who.failed")}</p> : null}
      <AttributeValues
        key={member?.id ?? ME}
        target="member"
        entityId={member?.id ?? ME}
        title={
          member === undefined
            ? aaw("attributes.you.title")
            : aaw("attributes.member.title", { name: member.name })
        }
        text={
          member === undefined
            ? aaw("attributes.you.text")
            : aaw("attributes.member.text", { name: member.name })
        }
        settingsLink={false}
        {...(admin
          ? {
              empty: {
                text:
                  member === undefined
                    ? aaw("attributes.memberEmpty.you")
                    : aaw("attributes.memberEmpty.member", { name: member.name }),
                action: (
                  <Button size="sm" variant="add" onClick={onAdd}>
                    {aaw("attributes.add")}
                  </Button>
                ),
              },
            }
          : {})}
      />
    </section>
  );
}
