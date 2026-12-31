import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Share } from 'react-native';

import { Button, ErrorText, Field, Screen, Txt } from '@/components/ui';
import { useAction, useApi, type Invite } from '@/lib/api';

export default function InvitePeopleScreen() {
  const api = useApi();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { busy, error, run } = useAction();
  const [invite, setInvite] = useState<Invite>();
  const [copied, setCopied] = useState(false);

  // On web this is a link to the site; in the app it opens the app.
  const link = invite && Linking.createURL(`/invite/${invite.token}`);

  const create = () =>
    run(async () => {
      setInvite(await api<Invite>('POST', `/groups/${groupId}/invites`));
      setCopied(false);
    });
  const cancel = () =>
    run(async () => {
      await api('DELETE', `/groups/${groupId}/invites/${invite!.id}`);
      setInvite(undefined);
    });
  const send = () =>
    run(async () => {
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(link!);
        setCopied(true);
      } else {
        await Share.share({ message: `Join my golf group on ForeBoard: ${link}` });
      }
    });

  return (
    <Screen>
      <Txt color="textSecondary">
        Anyone with the link can join this group for 7 days, so send it only to people you want in.
      </Txt>
      {!invite || !link ? (
        <Button title="Create invite link" onPress={create} disabled={busy} />
      ) : (
        <>
          <Field
            label="Invite link"
            help={`Works until ${new Date(invite.expiresAt).toLocaleDateString()}. It won't be shown again after you leave this screen.`}
            value={link}
            readOnly
            selectTextOnFocus
          />
          <Button title={Platform.OS !== 'web' ? 'Share link' : copied ? 'Copied' : 'Copy link'} onPress={send} disabled={busy} />
          <Button title="Cancel this link" kind="danger" onPress={cancel} disabled={busy} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
