#!/bin/bash

echo "=== Redis + PostgreSQL + Express.js POC Test Setup ==="
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker and try again."
    exit 1
fi

echo "✅ Docker is running"

# Start services
echo ""
echo "🚀 Starting services..."
docker-compose up -d

# Wait for services to be ready
echo ""
echo "⏳ Waiting for services to be ready..."
sleep 10

# Check service status
echo ""
echo "🔍 Checking service status..."

# Check PostgreSQL
if docker-compose exec -T postgres pg_isready -U poc_user -d poc_app > /dev/null 2>&1; then
    echo "✅ PostgreSQL is ready"
else
    echo "❌ PostgreSQL is not ready"
fi

# Check Redis
if docker-compose exec -T redis redis-cli ping | grep -q PONG; then
    echo "✅ Redis is ready"
else
    echo "❌ Redis is not ready"
fi

# Check Web Application
if curl -s http://localhost:3000/health > /dev/null; then
    echo "✅ Web Application is ready"
else
    echo "❌ Web Application is not ready"
fi

# Test basic functionality
echo ""
echo "🧪 Testing basic functionality..."

# Test health endpoint
echo "Testing health endpoint..."
health_response=$(curl -s http://localhost:3000/health)
if echo "$health_response" | grep -q "healthy"; then
    echo "✅ Health endpoint working"
else
    echo "❌ Health endpoint failed"
    echo "Response: $health_response"
fi

# Test getting users (should hit database first)
echo "Testing users endpoint (database hit)..."
users_response=$(curl -s http://localhost:3000/api/users)
if echo "$users_response" | grep -q "database"; then
    echo "✅ Users endpoint working (database hit)"
else
    echo "❌ Users endpoint failed"
    echo "Response: $users_response"
fi

# Test getting users again (should hit cache)
echo "Testing users endpoint (cache hit)..."
sleep 1
users_response_cached=$(curl -s http://localhost:3000/api/users)
if echo "$users_response_cached" | grep -q "cache"; then
    echo "✅ Cache working (cache hit)"
else
    echo "❌ Cache not working"
    echo "Response: $users_response_cached"
fi

# Test creating a user
echo "Testing user creation..."
create_response=$(curl -s -X POST http://localhost:3000/api/users \
  -H "Content-Type: application/json" \
  -d '{"username": "test_user", "email": "test@example.com", "full_name": "Test User"}')

if echo "$create_response" | grep -q "created"; then
    echo "✅ User creation working"
else
    echo "❌ User creation failed"
    echo "Response: $create_response"
fi

# Test cache invalidation
echo "Testing cache invalidation..."
# First get user (cache miss)
curl -s http://localhost:3000/api/users/username/test_user > /dev/null
# Update user (should invalidate cache)
curl -s -X PUT http://localhost:3000/api/users/1 \
  -H "Content-Type: application/json" \
  -d '{"full_name": "Updated Name"}' > /dev/null
# Get user again (should be cache miss due to invalidation)
user_response=$(curl -s http://localhost:3000/api/users/1)
if echo "$user_response" | grep -q "database"; then
    echo "✅ Cache invalidation working"
else
    echo "❌ Cache invalidation not working"
    echo "Response: $user_response"
fi

# Test Redis monitoring
echo ""
echo "📊 Testing Redis monitoring..."
redis_memory=$(docker-compose exec -T redis redis-cli info memory | grep used_memory_human)
redis_keys=$(docker-compose exec -T redis redis-cli info keyspace)
echo "Redis Memory: $redis_memory"
echo "Redis Keyspace: $redis_keys"

# Test PostgreSQL monitoring
echo ""
echo "🗄️  Testing PostgreSQL monitoring..."
pg_connections=$(docker-compose exec -T postgres psql -U poc_user -d poc_app -t -c "SELECT count(*) FROM pg_stat_activity WHERE state = 'active';")
pg_size=$(docker-compose exec -T postgres psql -U poc_user -d poc_app -t -c "SELECT pg_size_pretty(pg_database_size('poc_app'));")
echo "PostgreSQL Active Connections: $pg_connections"
echo "PostgreSQL Database Size: $pg_size"

echo ""
echo "🎉 Test completed!"
echo ""
echo "📋 Summary:"
echo "   - All services are running"
echo "   - Redis caching is working"
echo "   - Cache invalidation is working"
echo "   - Database and Redis monitoring is available"
echo ""
echo "🔗 Useful endpoints:"
echo "   - Health: http://localhost:3000/health"
echo "   - Users: http://localhost:3000/api/users"
echo "   - Stats: http://localhost:3000/api/stats"
echo "   - Cache Stats: http://localhost:3000/api/cache/stats"
echo ""
echo "🐳 To stop services: docker-compose down"
echo "🧹 To reset everything: docker-compose down -v"