# Konect: how to go live

## 1. Database (10 minutes)
1. At supabase.com create a free project.
2. Open **SQL Editor**, paste all of `schema.sql`, press **Run** (once only).
3. Open **Project Settings > API keys**. Copy the Project URL and the **anon** or **publishable** key.
4. Put them, and your support email, into `config.js`.
NEVER put the secret or service_role key in any file.

## 2. Website
1. Go to app.netlify.com/drop (or Cloudflare Pages) and upload this whole folder.
2. Copy your new web address.
3. In Supabase open **Authentication > URL Configuration**. Set **Site URL** to that address and add it under **Redirect URLs**.

## 3. Test with two phones
Create two accounts. Add each other as friends, send messages, post a photo and a video, list a product, report and block.
Supabase's built-in email sender is for testing and only sends a few emails. Before real users join, add your own email service under Authentication > SMTP.

## 4. Make yourself the moderator
After signing up, run this in SQL Editor with your own email:

    update public.profiles set is_admin = true where id = (select id from auth.users where email = 'YOU@EXAMPLE.COM');

Check reports daily: Profile > Settings and safety. To remove a user, use Authentication > Users.

## 5. Play Store
1. Go to pwabuilder.com, enter your web address, choose **Package for stores > Android**. Download the package.
2. **Keep the signing key file and its password safe.** You need them for every update.
3. The download includes `assetlinks.json`. Put it in a folder named `.well-known` inside this folder and upload the website again. Later add Google's "App signing key" SHA-256 from Play Console to the same file.
4. Create a Play Console account (US$25), upload the .aab file to **Closed testing**, and invite at least 12 testers for 14 days in a row.
5. In the store forms give your privacy policy address (yourwebsite/privacy.html) and use the same page for account deletion.

## Not included yet
Voice and video calls, push notifications, and payments.
