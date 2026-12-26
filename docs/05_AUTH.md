# Authentication (Firebase)

## Methods
| User | Method |
|---|---|
| Owner, manager, office staff | Google sign-in, or email + password with verified email |
| Operators | Email + password created by the manager (email verification not required) |
| Farmers | No web login; they use WhatsApp, matched by sender number |

Phone SMS OTP is billed per SMS and needs the paid Blaze plan. To show OTP in a demo,
try Firebase test phone numbers and check in your console that they work on your plan.

## Flow
1. Frontend signs in with the Firebase SDK and gets an ID token.
2. It sends the token as a Bearer header.
3. Backend verifies it with firebase-admin `auth.verify_id_token(token, check_revoked=True)`.
4. Backend looks up firebase_uid in users to get the role.
5. Unknown or inactive user: 403. Signing up never grants a role by itself.
6. Owner, manager and staff who signed in with email + password must have `email_verified = true`, otherwise 403.

```python
def current_user(cred = Depends(HTTPBearer()), db = Depends(get_db)):
    try:
        claims = auth.verify_id_token(cred.credentials, check_revoked=True)
    except Exception:
        raise ApiError(401, "invalid_token", "Invalid token")
    user = db.query(User).filter_by(firebase_uid=claims["uid"], active=True).first()
    if not user:
        raise ApiError(403, "not_registered", "Not registered")
    if (user.role != "operator" and claims["firebase"]["sign_in_provider"] == "password"
            and not claims.get("email_verified")):
        raise ApiError(403, "forbidden", "Verify your email first")
    return user

def require(*roles):
    def check(user = Depends(current_user)):
        if user.role not in roles:
            raise ApiError(403, "forbidden", "Not allowed")
        return user
    return check
```

## Adding users
No sign-up endpoint. Create the account in the Firebase console (Authentication > Users), then:
```
python -m scripts.add_user --uid <firebase uid> --name "Ramesh" --role operator
```
Roles: owner, manager, staff, operator. The script also changes roles and deactivates users; every change is written to audit_log.

## Role table
| Area | Owner | Manager | Staff | Operator |
|---|---|---|---|---|
| Dashboard | yes | yes | | |
| Farmers, fields | view | yes | yes | |
| Booking, availability | | yes | yes | |
| Change booking (reschedule, cancel, priority) | | yes | | |
| Schedule | | yes | yes | own jobs |
| Jobs (start, complete, confirm) | | | | own jobs |
| Waive stuck time | | yes | | |
| Diesel, breakdowns | | yes | | yes |
| Tool rentals | | yes | yes | |
| Bills | view | yes | yes | |
| Payments | view | yes (incl. reverse) | yes | |
| Inbox | | yes | yes | |
| Chat simulator | | yes | | |
| Photos (upload) | | yes | yes | yes |
| Photos (view) | yes | yes | yes | yes |

## Checklist
- Operators see only their own jobs (check ownership, not only role)
- Service account JSON stays on the server and out of Git
- Allow only the frontend origin in CORS
- Limit authorised domains in the Firebase console
- Log payments, payment reversals, priority changes, cancellations, stuck-time waivers and role changes in audit_log
- WhatsApp: verify the X-Hub-Signature-256 header on every webhook call
- Chat simulator needs a manager login; it runs the same agent but never trusts a phone number from a non-manager
- Uploads: only JPEG, PNG or WebP (checked by content), max 5 MB, random file names; viewing needs login
