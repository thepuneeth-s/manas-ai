#!/bin/bash

set -e

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_ENV="$PROJECT_DIR/frontend/.env.local"
BACKEND_ENV="$PROJECT_DIR/backend/.env"

missing=0

function show_ok() {
  echo -e "${GREEN}✓${NC} $1"
}

function show_warn() {
  echo -e "${YELLOW}⚠${NC} $1"
}

function show_err() {
  echo -e "${RED}✗${NC} $1"
}

function get_env_value() {
  local file="$1"
  local key="$2"
  if [[ ! -f "$file" ]]; then
    echo ""
    return
  fi

  local line
  line=$(grep -E "^${key}=" "$file" | tail -n 1 || true)
  echo "${line#*=}"
}

function is_placeholder() {
  local value="$1"
  [[ -z "$value" || "$value" == *"REPLACE_WITH"* || "$value" == "your_firebase_web_api_key" || "$value" == "your_firebase_app_id" || "$value" == "your_firebase_web_push_vapid_key" ]]
}

echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BLUE}  Firebase Setup Verification${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

if [[ -f "$FRONTEND_ENV" ]]; then
  show_ok "Found frontend/.env.local"
else
  show_err "Missing frontend/.env.local"
  exit 1
fi

if [[ -f "$BACKEND_ENV" ]]; then
  show_ok "Found backend/.env"
else
  show_err "Missing backend/.env"
  exit 1
fi

declare -a frontend_keys=(
  "NEXT_PUBLIC_FIREBASE_API_KEY"
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID"
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"
  "NEXT_PUBLIC_FIREBASE_APP_ID"
  "NEXT_PUBLIC_FIREBASE_VAPID_KEY"
)

echo ""
echo "Checking frontend Firebase keys..."
for key in "${frontend_keys[@]}"; do
  value=$(get_env_value "$FRONTEND_ENV" "$key")
  if is_placeholder "$value"; then
    show_err "$key is missing or placeholder"
    missing=1
  else
    show_ok "$key is set"
  fi
done

backend_cred=$(get_env_value "$BACKEND_ENV" "FIREBASE_CREDENTIALS")

echo ""
echo "Checking backend Firebase Admin credentials..."
if [[ -z "$backend_cred" ]]; then
  show_err "FIREBASE_CREDENTIALS not set in backend/.env"
  missing=1
else
  show_ok "FIREBASE_CREDENTIALS is set"

  if [[ "$backend_cred" == ./* ]]; then
    cred_path="$PROJECT_DIR/backend/${backend_cred#./}"
  else
    cred_path="$backend_cred"
  fi

  if [[ -f "$cred_path" ]]; then
    show_ok "Firebase Admin JSON exists at $cred_path"
  else
    show_warn "Firebase Admin JSON file not found at $cred_path"
    echo "    Download service-account JSON from Firebase Console and place it there."
    missing=1
  fi
fi

echo ""
if [[ $missing -eq 0 ]]; then
  echo -e "${GREEN}Firebase setup looks complete. Realtime notifications should work.${NC}"
  exit 0
fi

echo -e "${YELLOW}Firebase setup is incomplete. See FIREBASE_MANAS_AI_PM_SETUP.md for exact steps.${NC}"
exit 2
