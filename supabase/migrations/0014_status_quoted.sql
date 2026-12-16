-- A quote has been sent to the guest and staff are waiting for the answer.
alter type inquiry_status add value if not exists 'quoted' after 'replied';
