import "server-only";
import { AwsClient } from "aws4fetch";
import { config, features } from "./config";

/** A short-lived link the browser uses to put one file straight into the R2 bucket. */
export async function presignUpload(key: string, contentType: string) {
  if (!features.files) throw new Error("Cloudflare R2 is not set up yet.");
  const { accountId, accessKeyId, secretAccessKey, bucket, publicUrl } = config.r2;
  const client = new AwsClient({ accessKeyId: accessKeyId!, secretAccessKey: secretAccessKey!, service: "s3", region: "auto" });
  const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`);
  url.searchParams.set("X-Amz-Expires", "900");
  const signed = await client.sign(new Request(url, { method: "PUT", headers: { "Content-Type": contentType } }), {
    aws: { signQuery: true },
  });
  return { uploadUrl: signed.url, publicUrl: `${publicUrl}/${key}` };
}
