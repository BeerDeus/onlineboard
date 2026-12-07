#!/usr/bin/env bash
# Cree (si absent) les ressources Firebase du projet. Idempotent.
set -uo pipefail

P="${PROJECT_ID:-onlineboard-6991f}"
FIRESTORE_LOCATION="eur3"
RTDB_LOCATION="europe-west1"
STORAGE_LOCATION="EUROPE-WEST1"
BUCKET="${P}.firebasestorage.app"
RTDB_INSTANCE="${P}-default-rtdb"

TOKEN="$(gcloud auth print-access-token)"
api() { curl -sS -H "Authorization: Bearer ${TOKEN}" -H "x-goog-user-project: ${P}" -H "Content-Type: application/json" "$@"; }

echo "::group::Service account"
gcloud config list account --format 'value(core.account)'
echo "::endgroup::"

echo "::group::Enable APIs"
gcloud services enable --project "$P" \
  firestore.googleapis.com firebaserules.googleapis.com firebasedatabase.googleapis.com \
  firebasestorage.googleapis.com storage.googleapis.com identitytoolkit.googleapis.com \
  || echo "::warning::Impossible d'activer certaines APIs (droit serviceusage manquant ?)"
echo "::endgroup::"

echo "::group::Firestore (${FIRESTORE_LOCATION})"
if gcloud firestore databases describe --database='(default)' --project "$P" >/dev/null 2>&1; then
  echo "Firestore (default) existe deja."
else
  gcloud firestore databases create --database='(default)' --location="$FIRESTORE_LOCATION" --type=firestore-native --project "$P" \
    || echo "::error::Creation Firestore impossible"
fi
echo "::endgroup::"

echo "::group::Realtime Database (${RTDB_LOCATION})"
if pnpm exec firebase database:instances:list --project "$P" 2>/dev/null | grep -q "$RTDB_INSTANCE"; then
  echo "Instance RTDB existe deja."
else
  pnpm exec firebase database:instances:create "$RTDB_INSTANCE" --location "$RTDB_LOCATION" --project "$P" --non-interactive \
    || echo "::error::Creation RTDB impossible"
fi
echo "::endgroup::"

echo "::group::Storage bucket (${STORAGE_LOCATION})"
if gcloud storage buckets describe "gs://${BUCKET}" --project "$P" >/dev/null 2>&1; then
  echo "Bucket ${BUCKET} existe deja."
else
  api -X POST "https://firebasestorage.googleapis.com/v1alpha/projects/${P}/defaultBucket" \
    -d "{\"location\":\"${STORAGE_LOCATION}\",\"storageClass\":\"STANDARD\"}" \
    || echo "::error::Creation bucket impossible"
  echo
fi
# CORS pour les uploads/lectures depuis le site (canvas, modeles 3D)
cat > /tmp/cors.json <<CORS
[{"origin":["https://jdr.manaorbit.app","http://localhost:5173"],"method":["GET","HEAD"],"responseHeader":["Content-Type","Content-Length","Range"],"maxAgeSeconds":3600}]
CORS
gcloud storage buckets update "gs://${BUCKET}" --cors-file=/tmp/cors.json --project "$P" \
  || echo "::warning::CORS non applique"
echo "::endgroup::"

echo "::group::Auth"
CFG="$(api "https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config")"
echo "$CFG" | grep -A6 authorizedDomains || echo "$CFG" | head -20
GOOGLE="$(api "https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/defaultSupportedIdpConfigs/google.com")"
if echo "$GOOGLE" | grep -q '"enabled": true'; then
  echo "Fournisseur Google actif."
else
  echo "::warning::Fournisseur Google non actif : Console Firebase > Authentication > Sign-in method > Google > Activer"
  echo "$GOOGLE" | head -10
fi
echo "::endgroup::"
