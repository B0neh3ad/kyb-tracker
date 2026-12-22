alter table kyb.requests
  add column map_message text
  check (map_message is null or length(trim(map_message)) between 1 and 60);
