import { mobileJson, mobileOptions } from "@/lib/mobile-auth";
import {
  LATEST_APP_BUILD,
  LATEST_APP_MESSAGE,
  LATEST_APP_TITLE,
  LATEST_APP_URL,
  LATEST_APP_VERSION,
} from "@/lib/app-version";

export function OPTIONS() {
  return mobileOptions();
}

export function GET() {
  return mobileJson({
    version: LATEST_APP_VERSION,
    build: LATEST_APP_BUILD,
    title: LATEST_APP_TITLE,
    message: LATEST_APP_MESSAGE,
    url: LATEST_APP_URL,
  });
}
