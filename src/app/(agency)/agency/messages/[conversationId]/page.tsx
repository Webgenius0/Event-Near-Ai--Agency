import { ConversationPage } from '@/features/agency/messages/messages-page';

/** G-58–G-61. Another agency's conversation id renders Not found (ISO-P). */
export default async function AgencyConversationRoute({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  return <ConversationPage conversationId={decodeURIComponent(conversationId)} />;
}
