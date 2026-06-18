def parse_stremio_hash(hash_str):
    # remove #/player/
    if hash_str.startswith('#/player/'):
        hash_str = hash_str[9:]
    
    parts = hash_str.split('/')
    print("Parts:", len(parts))
    for i, p in enumerate(parts):
        print(f"  {i}: {p}")

hash1 = '#/player/eyJpIjoieStld.../manifest.json/https%3A%2F%2Fv3-cinemeta.strem.io%2Fmanifest.json/movie/tt12345/tt12345'
parse_stremio_hash(hash1)
