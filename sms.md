attachment:
- guid (example: 04A0E5E0-D796-4165-971A-8C83295AB10F)
- created_at (example: 369254361)
- filename (example: ~/Library/SMS/Attachments/3f/15/4AF9A2F2-0FD9-46F5-B8B1-FF1F68DD107B/0_1.jpg) -> but here you have to check them at: ./3gs_recovered_sms/Attachments/.../0_1.jpg
- mime_type (image/jpeg etc)
- is_outgoing (0 or 1)

handle:

chat:
- guid (example: SMS;-;+33600000000)
- style (example: 45)
- state (example: 3)
- account_id (example: A37E2AA9-C353-4F2F-9E2B-A142AD095EEE)
- properties (blob)
- chat_identifier (example: +33600000000)
- service_name (example: SMS)
- room_name (example: null)
- account_login (example: E:)
- is_archived (0 or 1)
- last_addressed_handle (example: null)

chat_handle_join:
- chat_id
- handle_id

chat_message_join:
- chat_id
- message_id

handle:
- id (example: +33600000000)
- country (example: fr)
- service (example: SMS)
- uncanonicalized_id (example: null)

message:
- guid (example: 85EF1E0B-FE0D-42FB-B94A-C247DD7D1BBB)
- text (example: Ok)
- replace (example: 0)
- service_center (example: null)
- handle_id (example: 1)
- subject (example: null)
- country (example: fr)
- attributed_body (blob)
- version (example: 1)
- type (example: 0)
- service (example: SMS)
- account (example: null)
- account_guid (example: A37E2AA9-C353-4F2F-9E2B-A142AD095EEE)
- error (example: 0)
- date (example: 368015251)
- date_read (example: 368015251)
- date_delivered (example: 368015251)
- is_delivered (example: 0)
- is_finished (example: 1)
- is_emote (example: 0)
- is_from_me (example: 0)
- is_empty
- is_delayed
- is_auto_reply
- is_prepared
- is_read
- is_system_message
- is_sent
- has_dd_result
- is_service_message
- is_forward
- was_downgraded
- is_archive
- cache_has_attachments
- cache_roomnames
- was_data_detected (example: 1)
- was_deduplicated (example: 0)

message_attachments:
- message_id
- attachment_id
