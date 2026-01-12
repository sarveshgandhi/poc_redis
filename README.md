# Redis + PostgreSQL + Express.js POC

This Proof of Concept demonstrates how Redis caching works between a web application and a PostgreSQL database. The application shows cache-aside pattern implementation with automatic cache invalidation.

## Architecture

- **Redis**: Caching layer for frequently accessed data
- **PostgreSQL**: Primary database for persistent storage
- **Express.js**: Web application server with caching logic

## Services

1. **Redis Cache** (Port 6379)
2. **PostgreSQL Database** (Port 5432)
3. **Express.js Web App** (Port 3000)

## Quick Start

### Prerequisites

- Docker
- Docker Compose

### Running the POC

1. Clone this repository
2. Start all services:
   ```bash
   docker-compose up -d
   ```

3. Wait for services to be healthy:
   ```bash
   docker-compose ps
   ```

4. Check application health:
   ```bash
   curl http://localhost:3000/health
   ```

5. When done, stop all services:
   ```bash
   docker-compose down
   ```

## API Endpoints

### Health Check
```bash
curl http://localhost:3000/health
```

### User Management

#### Get All Users (with caching)
```bash
# First request - will hit database
curl http://localhost:3000/api/users

# Second request - will hit cache
curl http://localhost:3000/api/users
```

#### Get User by ID (with caching)
```bash
# Get user with ID 1
curl http://localhost:3000/api/users/1

# Check cache hit/miss in response
```

#### Get User by Username (with caching)
```bash
curl http://localhost:3000/api/users/username/john_doe
```

#### Create User
```bash
curl -X POST http://localhost:3000/api/users \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice_jones",
    "email": "alice@example.com",
    "full_name": "Alice Jones"
  }'
```

#### Update User
```bash
curl -X PUT http://localhost:3000/api/users/1 \
  -H "Content-Type: application/json" \
  -d '{
    "full_name": "John Updated Doe"
  }'
```

#### Delete User
```bash
curl -X DELETE http://localhost:3000/api/users/1
```

### User Activity

#### Get User Activity (with caching)
```bash
curl http://localhost:3000/api/users/1/activity
```

#### Log User Activity
```bash
curl -X POST http://localhost:3000/api/users/1/activity \
  -H "Content-Type: application/json" \
  -d '{
    "action": "login",
    "details": "User logged in from web browser"
  }'
```

### Statistics

#### Get Application Statistics
```bash
curl http://localhost:3000/api/stats
```

#### Get Cache Statistics
```bash
curl http://localhost:3000/api/cache/stats
```

#### Clear All Cache
```bash
curl -X DELETE http://localhost:3000/api/cache/clear
```

## Cache Behavior Demonstration

### 1. Cache Hit/Miss Demonstration

```bash
# First request - Cache MISS (hits database)
curl http://localhost:3000/api/users/1
# Response: "source": "database", "cached": false

# Second request - Cache HIT (hits Redis)
curl http://localhost:3000/api/users/1
# Response: "source": "cache", "cached": true
```

### 2. Cache Invalidation Demonstration

```bash
# 1. Get user data (cached)
curl http://localhost:3000/api/users/1

# 2. Update user (invalidates cache)
curl -X PUT http://localhost:3000/api/users/1 \
  -H "Content-Type: application/json" \
  -d '{"full_name": "Updated Name"}'

# 3. Get user again (cache miss, hits database)
curl http://localhost:3000/api/users/1
# Response: "source": "database", "cached": false
```

### 3. Performance Comparison

```bash
# Measure response time for database hit
time curl -s http://localhost:3000/api/users/999 > /dev/null

# Measure response time for cache hit (after first request)
time curl -s http://localhost:3000/api/users/1 > /dev/null
```

## Monitoring Database Load

### PostgreSQL Monitoring Commands

```bash
# Check active connections
docker exec -it poc_postgres psql -U poc_user -d poc_app -c "SELECT count(*) as active_connections FROM pg_stat_activity WHERE state = 'active';"

# Check database size
docker exec -it poc_postgres psql -U poc_user -d poc_app -c "SELECT pg_size_pretty(pg_database_size('poc_app')) as database_size;"

# Monitor active queries
docker exec -it poc_postgres psql -U poc_user -d poc_app -c "SELECT pid, usename, application_name, state, query_start, query FROM pg_stat_activity WHERE state = 'active' ORDER BY query_start;"

# Check table sizes
docker exec -it poc_postgres psql -U poc_user -d poc_app -c "SELECT schemaname, tablename, pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) as size FROM pg_tables WHERE schemaname = 'public' ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;"

# Monitor slow queries (queries taking more than 1 second)
docker exec -it poc_postgres psql -U poc_user -d poc_app -c "SELECT query, mean_time, calls FROM pg_stat_statements WHERE mean_time > 1000 ORDER BY mean_time DESC LIMIT 10;"
```

### Enable pg_stat_statements (if needed)

```bash
# Connect to PostgreSQL
docker exec -it poc_postgres psql -U poc_user -d poc_app

# Enable extension
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

# Reload configuration
SELECT pg_reload_conf();
```

## Monitoring Redis Load

### Redis Monitoring Commands

```bash
# Check Redis memory usage
docker exec -it poc_redis redis-cli info memory

# Check key count and expiration
docker exec -it poc_redis redis-cli info keyspace

# Monitor Redis performance stats
docker exec -it poc_redis redis-cli info stats

# Check Redis hit rate
docker exec -it poc_redis redis-cli info stats | grep -E "(keyspace_hits|keyspace_misses|hit_rate)"

# List all keys (for debugging)
docker exec -it poc_redis redis-cli KEYS "*"

# Get key details
docker exec -it poc_redis redis-cli TYPE user:1
docker exec -it poc_redis redis-cli TTL user:1

# Monitor Redis in real-time
docker exec -it poc_redis redis-cli monitor

# Check Redis slow log
docker exec -it poc_redis redis-cli slowlog get 10
```

### Redis Memory Analysis

```bash
# Get detailed memory info
docker exec -it poc_redis redis-cli info memory | grep -E "(used_memory_human|used_memory_peak_human|mem_fragmentation_ratio)"

# Check memory usage by key pattern
docker exec -it poc_redis redis-cli --bigkeys
```

## Cache Strategy

### Cache TTL (Time To Live)
- **Users**: 10 minutes
- **Statistics**: 5 minutes  
- **User Activity**: 3 minutes

### Cache Invalidation Rules
- User updates invalidate user-specific cache
- User updates invalidate general user lists
- Activity updates invalidate user activity cache

### Cache Patterns
- `user:{id}` - Individual user data
- `user:username:{username}` - User by username
- `users:{limit}:{offset}` - User lists
- `activity:{userId}:{limit}` - User activity
- `stats:app` - Application statistics

## Performance Benefits

### Expected Improvements
- **Cache Hit Response Time**: ~1-5ms
- **Database Query Time**: ~10-50ms
- **Cache Hit Rate**: 70-90% for frequently accessed data

### Load Distribution
- **Cache Layer**: Handles 70-90% of read requests
- **Database**: Handles 10-30% of read requests + all writes

## Troubleshooting

### Common Issues

1. **Services not starting**
   ```bash
   docker-compose logs
   ```

2. **Database connection issues**
   ```bash
   docker exec -it poc_postgres pg_isready -U poc_user -d poc_app
   ```

3. **Redis connection issues**
   ```bash
   docker exec -it poc_redis redis-cli ping
   ```

4. **Application errors**
   ```bash
   docker logs poc_webapp
   ```

### Reset Everything

```bash
# Stop and remove all containers
docker-compose down -v

# Remove volumes (resets data)
docker volume rm poc_redis_data poc_postgres_data

# Start fresh
docker-compose up -d
```

## Files Structure

```
.
├── docker-compose.yml     # Docker Compose configuration
├── Dockerfile            # Express.js application container
├── package.json          # Node.js dependencies
├── database/
│   └── init.sql         # Database schema and sample data
├── src/
│   ├── index.js         # Main application server
│   └── utils/
│       ├── database.js  # PostgreSQL connection and queries
│       └── redis.js     # Redis connection and operations
└── README.md            # This file
```

## Next Steps

1. **Load Testing**: Use tools like Apache Bench or Artillery to test performance
2. **Monitoring**: Add Prometheus/Grafana for metrics visualization
3. **Caching Strategy**: Implement more sophisticated caching patterns
4. **Scaling**: Add horizontal scaling for the web application
5. **Redis Clustering**: Implement Redis clustering for high availability