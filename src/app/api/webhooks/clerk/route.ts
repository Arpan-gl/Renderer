import { Webhook } from 'svix'
import { headers } from 'next/headers'
import { WebhookEvent } from '@clerk/nextjs/server'
import { upsertUser, updateUserLastLogin } from '@/lib/database'

export async function POST(req: Request) {
  // Get the Svix headers for verification
  const headerPayload = await headers()
  const svix_id = headerPayload.get('svix-id')
  const svix_timestamp = headerPayload.get('svix-timestamp')
  const svix_signature = headerPayload.get('svix-signature')

  // If there are no headers, error out
  if (!svix_id || !svix_timestamp || !svix_signature) {
    return new Response('Error occured -- no svix headers', {
      status: 400
    })
  }

  // Get the body
  const payload = await req.json()
  const body = JSON.stringify(payload)

  // Create a new Svix instance with your secret.
  const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET!)

  let evt: WebhookEvent

  // Verify the payload with the headers
  try {
    evt = wh.verify(body, {
      'svix-id': svix_id,
      'svix-timestamp': svix_timestamp,
      'svix-signature': svix_signature,
    }) as WebhookEvent
  } catch (err) {
    console.error('Error verifying webhook:', err)
    return new Response('Error occured', {
      status: 400
    })
  }

  // Handle the webhook
  const eventType = evt.type

  if (eventType === 'user.created' || eventType === 'user.updated') {
    const { id, email_addresses, first_name, last_name, image_url } = evt.data

    const email = email_addresses?.[0]?.email_address
    const name = first_name && last_name 
      ? `${first_name} ${last_name}` 
      : first_name || last_name || undefined

    if (!email) {
      return new Response('Error: No email address', { status: 400 })
    }

    try {
      await upsertUser({
        clerk_id: id,
        email,
        name,
        image_url: image_url || undefined,
      })
      console.log(`User ${eventType}: ${email}`)
    } catch (error) {
      console.error(`Error ${eventType} user:`, error)
      return new Response(`Error ${eventType} user`, { status: 500 })
    }
  }

  if (eventType === 'session.created') {
    const { user_id } = evt.data
    if (user_id) {
      try {
        await updateUserLastLogin(user_id)
      } catch (error) {
        console.error('Error updating last login:', error)
      }
    }
  }

  return new Response('', { status: 200 })
}

